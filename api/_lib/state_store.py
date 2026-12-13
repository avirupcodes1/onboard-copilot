"""Durable storage for the app's working data (tasks, comments, questions…).

Same Upstash Redis database as `doc_store`, one hash per kind of record:

    onboard:tasks        task_id            → task
    onboard:comments     task_id:comment_id → comment
    onboard:activity     task_id:entry_id   → activity entry
    onboard:attachments  task_id:file_id    → file details (no bytes)
    onboard:files        file_id            → file bytes, base64 (read on download)
    onboard:questions    question_id        → escalated question
    onboard:gaps         gap_id             → handbook gap
    onboard:people       employee_id        → {employee, account} for new hires
                                              an admin added
    onboard:state:version  int, bumped on every change
    onboard:state:seeded   set once the demo data has been written

Comments, activity and files are one field each, so two people adding one at
the same moment can't overwrite each other. Every record is stored as
{"pos": <sort key>, "data": <record>} so lists keep their order.
"""
import base64
import json
from typing import Dict, List, Optional, Tuple

from . import kv

TASKS = "onboard:tasks"
COMMENTS = "onboard:comments"
ACTIVITY = "onboard:activity"
ATTACHMENTS = "onboard:attachments"
FILES = "onboard:files"
QUESTIONS = "onboard:questions"
GAPS = "onboard:gaps"
PEOPLE = "onboard:people"
VERSION_KEY = "onboard:state:version"
SEEDED_KEY = "onboard:state:seeded"

RECORD_KEYS = (TASKS, COMMENTS, ACTIVITY, ATTACHMENTS, QUESTIONS, GAPS, PEOPLE)


def put(key: str, field: str, record: dict, pos: float) -> list:
    return ["HSET", key, field, json.dumps({"pos": pos, "data": record}, default=str)]


def put_file(file_id: str, data: bytes) -> list:
    return ["HSET", FILES, file_id, base64.b64encode(data).decode("ascii")]


def drop(key: str, *fields: str) -> list:
    return ["HDEL", key, *fields]


def commit(commands: List[list]) -> int:
    """Apply the commands together and bump the version; returns the new version."""
    results = kv.transaction([*commands, ["INCR", VERSION_KEY]])
    return int(results[-1])


def claim_seed() -> bool:
    """True for exactly one caller: the one that should write the demo data."""
    (res,) = kv.pipeline([["SET", SEEDED_KEY, "1", "NX"]])
    return res == "OK"


def release_seed() -> None:
    try:
        kv.pipeline([["DEL", SEEDED_KEY]])
    except kv.KVError:
        pass


def load() -> Tuple[Dict[str, List[Tuple[float, dict]]], int]:
    """Every record as (position, record), grouped by hash and sorted, plus the version."""
    results = kv.transaction([*(["HGETALL", k] for k in RECORD_KEYS), ["GET", VERSION_KEY]])
    out: Dict[str, List[dict]] = {}
    for key, flat in zip(RECORD_KEYS, results):
        rows = []
        for field, raw in kv.hash_pairs(flat):
            try:
                row = json.loads(raw)
                rows.append((float(row.get("pos") or 0), row["data"]))
            except (TypeError, ValueError, KeyError):
                print(f"[state_store] skipping unreadable {key} entry {field!r}")
        out[key] = sorted(rows, key=lambda r: r[0])
    return out, int(results[-1] or 0)


def get_file(file_id: str) -> Optional[bytes]:
    (raw,) = kv.pipeline([["HGET", FILES, file_id]])
    return base64.b64decode(raw) if raw else None
