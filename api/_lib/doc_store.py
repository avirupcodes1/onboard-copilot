"""Durable storage for handbook documents admins upload.

Vercel runs the API as serverless functions, so the in-memory store is lost
on every cold start and redeploy, and each running copy has its own memory.
Uploaded documents are therefore kept in Upstash Redis (Vercel Storage →
Upstash for Redis), talked to through `kv`.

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
from datetime import datetime, timezone
from typing import Dict, List, Tuple

from . import kv

DOCS_KEY = "onboard:docs"
VERSION_KEY = "onboard:docs:version"
# Upstash caps a single request; keep a stored document well under it.
MAX_TEXT_BYTES = 1_000_000

DocStoreError = kv.KVError
enabled = kv.enabled


def _write(command: list) -> int:
    """Apply one change and bump the version atomically; returns the new version."""
    _, version = kv.transaction([command, ["INCR", VERSION_KEY]])
    return int(version)


def version() -> int:
    (v,) = kv.pipeline([["GET", VERSION_KEY]])
    return int(v or 0)


def load_all() -> Tuple[List[dict], int]:
    """Every stored entry and the version they belong to, read together."""
    flat, v = kv.transaction([["HGETALL", DOCS_KEY], ["GET", VERSION_KEY]])
    entries: Dict[str, dict] = {}
    for field, raw in kv.hash_pairs(flat):
        try:
            entry = json.loads(raw)
        except (TypeError, ValueError):
            print(f"[doc_store] skipping unreadable entry {field!r}")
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
