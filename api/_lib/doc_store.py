"""Durable storage for handbook documents admins upload.

Vercel runs the API as serverless functions, so the in-memory store is lost
on every cold start and redeploy, and each running copy has its own memory.
Uploaded documents are therefore kept in Upstash Redis (Vercel Storage →
Upstash for Redis), talked to over its REST API with the standard library.

Layout:
    onboard:docs          hash  doc_id → JSON {id, title, text, uploaded_at}
                                or {id, deleted: true} for a built-in doc
                                an admin removed
    onboard:docs:version  int   bumped on every change, so other copies can
                                tell cheaply when to reload

Without the env vars (local dev) `enabled()` is False and the store keeps
today's in-memory behaviour.
"""
import json
import os
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

DOCS_KEY = "onboard:docs"
VERSION_KEY = "onboard:docs:version"
TIMEOUT_SECONDS = 6
# Upstash caps a single request; keep a stored document well under it.
MAX_TEXT_BYTES = 1_000_000


class DocStoreError(RuntimeError):
    """Storage is configured but a call to it failed."""


def _config() -> Tuple[Optional[str], Optional[str]]:
    # Vercel's Upstash integration sets KV_REST_API_*; Upstash's own console
    # shows UPSTASH_REDIS_REST_*. Accept either.
    url = os.getenv("KV_REST_API_URL") or os.getenv("UPSTASH_REDIS_REST_URL")
    token = os.getenv("KV_REST_API_TOKEN") or os.getenv("UPSTASH_REDIS_REST_TOKEN")
    return (url.rstrip("/") if url else None), token


def enabled() -> bool:
    url, token = _config()
    return bool(url and token)


def _post(path: str, body) -> object:
    url, token = _config()
    req = urllib.request.Request(
        f"{url}{path}",
        data=json.dumps(body).encode("utf-8"),
        method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as res:
            return json.loads(res.read() or b"null")
    except urllib.error.HTTPError as exc:
        # Never include the token; the body carries Upstash's error message.
        detail = exc.read()[:200].decode("utf-8", errors="ignore")
        raise DocStoreError(f"document storage returned {exc.code}: {detail}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise DocStoreError(f"document storage unreachable: {exc}") from None


def _results(path: str, commands: List[list]) -> list:
    out = _post(path, commands)
    if isinstance(out, dict) and out.get("error"):
        raise DocStoreError(str(out["error"]))
    if not isinstance(out, list):
        raise DocStoreError("unexpected response from document storage")
    results = []
    for item in out:
        if isinstance(item, dict) and item.get("error"):
            raise DocStoreError(str(item["error"]))
        results.append(item.get("result") if isinstance(item, dict) else item)
    return results


def _write(command: list) -> int:
    """Apply one change and bump the version atomically; returns the new version."""
    _, version = _results("/multi-exec", [command, ["INCR", VERSION_KEY]])
    return int(version)


def version() -> int:
    (v,) = _results("/pipeline", [["GET", VERSION_KEY]])
    return int(v or 0)


def load_all() -> Tuple[List[dict], int]:
    """Every stored entry and the version they belong to, read together."""
    flat, v = _results("/multi-exec", [["HGETALL", DOCS_KEY], ["GET", VERSION_KEY]])
    entries: Dict[str, dict] = {}
    flat = flat or []
    for i in range(0, len(flat) - 1, 2):
        try:
            entry = json.loads(flat[i + 1])
        except (TypeError, ValueError):
            print(f"[doc_store] skipping unreadable entry {flat[i]!r}")
            continue
        if isinstance(entry, dict) and entry.get("id"):
            entries[entry["id"]] = entry
    return sorted(entries.values(), key=lambda e: e.get("uploaded_at") or ""), int(v or 0)


def save(doc_id: str, title: str, text: str) -> int:
    entry = {"id": doc_id, "title": title, "text": text, "uploaded_at": datetime.now(timezone.utc).isoformat()}
    return _write(["HSET", DOCS_KEY, doc_id, json.dumps(entry)])


def remove(doc_id: str, built_in: bool) -> int:
    # A built-in document lives on disk, so removing it needs a marker that
    # outlives restarts; an upload is simply dropped.
    if built_in:
        return _write(["HSET", DOCS_KEY, doc_id, json.dumps({"id": doc_id, "deleted": True})])
    return _write(["HDEL", DOCS_KEY, doc_id])
