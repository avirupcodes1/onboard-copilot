"""Minimal Upstash Redis REST client (standard library only).

Vercel's Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN;
Upstash's own console shows UPSTASH_REDIS_REST_URL / _TOKEN. Either works.
When neither is set, `enabled()` is False and callers keep data in memory.
"""
import json
import os
import urllib.error
import urllib.request
from typing import List, Optional, Tuple

TIMEOUT_SECONDS = 6


class KVError(RuntimeError):
    """Storage is configured but a call to it failed."""


def _config() -> Tuple[Optional[str], Optional[str]]:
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
        raise KVError(f"storage returned {exc.code}: {detail}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise KVError(f"storage unreachable: {exc}") from None


def _results(path: str, commands: List[list]) -> list:
    out = _post(path, commands)
    if isinstance(out, dict) and out.get("error"):
        raise KVError(str(out["error"]))
    if not isinstance(out, list):
        raise KVError("unexpected response from storage")
    results = []
    for item in out:
        if isinstance(item, dict) and item.get("error"):
            raise KVError(str(item["error"]))
        results.append(item.get("result") if isinstance(item, dict) else item)
    return results


def pipeline(commands: List[list]) -> list:
    """Several commands in one request, not atomic."""
    return _results("/pipeline", commands)


def transaction(commands: List[list]) -> list:
    """Several commands applied together (MULTI/EXEC)."""
    return _results("/multi-exec", commands)


def hash_pairs(flat) -> List[Tuple[str, str]]:
    """HGETALL's flat [field, value, field, value, …] as pairs."""
    flat = flat or []
    return [(flat[i], flat[i + 1]) for i in range(0, len(flat) - 1, 2)]
