"""Application state: handbook, people, tasks, comments, files, questions, gaps.

Each copy of the API keeps the state in memory and serves reads from there.
When Upstash storage is configured (see `kv`), every change is also saved
there before the request returns:

- handbook uploads and removals through `doc_store`;
- everything else through `state_store`, one record per change.

Every copy loads both at start-up, and `sync()` (run by `get_store()`, at
most every SYNC_SECONDS) compares two version counters with storage and
reloads only what another copy changed. The demo data is written to storage
once, by the first copy to start against an empty database.

Without storage (local dev), state lives only in memory and resets on restart.
"""
import json
import os
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from contextlib import contextmanager

from . import auth, doc_store, kv, rag, state_store as st
from .models import DocumentMeta, EscalatedQuestion, Gap

_SEED_DIR = os.path.join(os.path.dirname(__file__), "seed")
_DOCS_DIR = os.path.join(_SEED_DIR, "docs")
# How often a running copy asks storage whether another copy changed anything.
SYNC_SECONDS = float(os.getenv("STORE_SYNC_SECONDS") or os.getenv("DOCS_SYNC_SECONDS") or "1")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


STATUS_LABELS = {"pending": "To do", "in-progress": "In progress", "done": "Completed"}

# Pre-assigned tasks so every mentee dashboard is populated on first load.
_SEED_TASKS = [
    # Jordan Lee (emp-1) — Engineering, mentor Sarah (mentor-1)
    {"id": "t-1", "title": "Complete IT security training", "description": "Finish the mandatory security awareness course and pass the quiz (80%+) to unlock production access.", "category": "Compliance", "estimated_time": "30 min", "status": "done", "assigned_to": "emp-1", "assigned_by": "mentor-1", "assigned_by_name": "Sarah Chen"},
    {"id": "t-2", "title": "Set up local dev environment", "description": "Clone the monorepo, install deps, and get services running locally per the engineering guide.", "category": "Tools", "estimated_time": "45 min", "status": "in-progress", "assigned_to": "emp-1", "assigned_by": "mentor-1", "assigned_by_name": "Sarah Chen"},
    {"id": "t-3", "title": "First 1:1 with your mentor", "description": "Schedule and complete your first sync with Sarah Chen.", "category": "People", "estimated_time": "30 min", "status": "done", "assigned_to": "emp-1", "assigned_by": "mentor-1", "assigned_by_name": "Sarah Chen"},
    {"id": "t-4", "title": "Open your first pull request", "description": "Make a small change and open a PR following the 2-approval, CI-green workflow.", "category": "Learning", "estimated_time": "1 hour", "status": "pending", "assigned_to": "emp-1", "assigned_by": "mentor-1", "assigned_by_name": "Sarah Chen"},
    # Priya Kapoor (emp-2) — Product, mentor Priya Patel (mentor-3)
    {"id": "t-5", "title": "Set up product tooling", "description": "Get access to Jira, Confluence, and Figma with the right permissions.", "category": "Tools", "estimated_time": "20 min", "status": "done", "assigned_to": "emp-2", "assigned_by": "mentor-3", "assigned_by_name": "Priya Patel"},
    {"id": "t-6", "title": "Review the Q3 product roadmap", "description": "Read the roadmap and note questions for your mentor.", "category": "Learning", "estimated_time": "45 min", "status": "pending", "assigned_to": "emp-2", "assigned_by": "mentor-3", "assigned_by_name": "Priya Patel"},
    # Marcus Stone (emp-3) — Sales, mentor Mike Johnson (mentor-2)
    {"id": "t-7", "title": "Salesforce CRM walkthrough", "description": "Complete the CRM tour and log five practice opportunities.", "category": "Tools", "estimated_time": "60 min", "status": "pending", "assigned_to": "emp-3", "assigned_by": "mentor-2", "assigned_by_name": "Mike Johnson"},
    {"id": "t-8", "title": "Study the sales playbook", "description": "Read the playbook: process stages, BANT qualification, and commission structure.", "category": "Learning", "estimated_time": "45 min", "status": "in-progress", "assigned_to": "emp-3", "assigned_by": "mentor-2", "assigned_by_name": "Mike Johnson"},
]

# One pre-escalated question so the mentor's review inbox isn't empty.
_SEED_ESCALATION = {
    "question": "What's the parental leave policy for employees in Germany?",
    "mentee_id": "emp-1", "mentee_name": "Jordan Lee", "mentor_id": "mentor-1",
    "reason": "Low retrieval confidence; the docs only cover US-based employees.",
}


class Store:
    def __init__(self):
        self.documents: Dict[str, dict] = {}
        self.chunks: List[dict] = []
        self.index: Optional[rag.HybridIndex] = None
        # Versions of stored documents / app data this copy has loaded; None = not loaded.
        self.docs_version: Optional[int] = None
        self.state_version: Optional[int] = None
        self._checked = 0.0
        self._sync_lock = threading.Lock()
        self._pending = threading.local()  # changes queued by the current request
        self._seeding = False
        self._seed_employees: List[dict] = []
        self._task_pos: Dict[str, float] = {}  # each task's sort key in storage
        self.employees: List[dict] = []
        self.mentors: List[dict] = []
        self.tasks: List[dict] = []
        self.gaps: List[Gap] = []
        self.questions: List[EscalatedQuestion] = []
        # Task collaboration: comments, files and history, keyed by task id.
        self.comments: Dict[str, List[dict]] = {}
        self.attachments: Dict[str, List[dict]] = {}
        self.activity: Dict[str, List[dict]] = {}
        self._seed()

    # ── seeding ───────────────────────────────────────────────────────────────
    def _seed(self):
        self._load_documents()

        people = os.path.join(_SEED_DIR, "people.json")
        if os.path.exists(people):
            with open(people, encoding="utf-8") as fh:
                data = json.load(fh)
            self.mentors = data.get("mentors", [])
            self._seed_employees = data.get("employees", [])
            self.employees = list(self._seed_employees)

        # Build the demo data in memory first: it's what a copy serves if
        # storage is unreachable, and what the first copy writes to storage.
        self._seeding = True
        try:
            self._seed_demo()
        finally:
            self._seeding = False
        if not kv.enabled():
            return
        try:
            if st.claim_seed():
                try:
                    self.state_version = st.commit(self._snapshot())
                    print("[store] wrote the demo data to storage")
                except kv.KVError:
                    st.release_seed()
                    raise
            else:
                self._load_state()
        except kv.KVError as exc:
            print(f"[store] couldn't reach storage, serving demo data for now: {exc}")

    def _seed_demo(self):
        self.tasks = [dict(t) for t in _SEED_TASKS]
        created = (datetime.now(timezone.utc) - timedelta(days=3)).isoformat()
        for t in self.tasks:
            self.log(t["id"], t.get("assigned_by"), t.get("assigned_by_name"), "created", "created this task", at=created)
            if t.get("status") != "pending":
                self.log(t["id"], t.get("assigned_to"), self._name(t.get("assigned_to")), "status",
                         f"moved this to {STATUS_LABELS[t['status']]}", at=created, frm="pending", to=t["status"])
        self.questions = [
            EscalatedQuestion(id=f"q-{uuid.uuid4().hex[:8]}", status="open", created_at=_now(), **_SEED_ESCALATION)
        ]

    def _ingest(self, doc_id: str, title: str, text: str, source: str):
        self.documents[doc_id] = {"id": doc_id, "title": title, "source": source}
        self.chunks = [c for c in self.chunks if c["doc_id"] != doc_id]
        self.chunks.extend(rag.chunk_markdown(doc_id, title, text))

    def _rebuild_index(self):
        self.index = rag.HybridIndex(self.chunks)

    # ── handbook documents: built-in files plus stored uploads ───────────────
    def _load_documents(self) -> None:
        """Rebuild documents from the seed files and everything in storage.

        Built into locals and swapped in at the end, so a request running on
        another thread never sees a half-loaded handbook.
        """
        documents: Dict[str, dict] = {}
        chunks: Dict[str, List[dict]] = {}

        def add(doc_id, title, text, source):
            documents[doc_id] = {"id": doc_id, "title": title, "source": source}
            chunks[doc_id] = rag.chunk_markdown(doc_id, title, text)

        if os.path.isdir(_DOCS_DIR):
            for fname in sorted(os.listdir(_DOCS_DIR)):
                if not fname.endswith(".md"):
                    continue
                with open(os.path.join(_DOCS_DIR, fname), encoding="utf-8") as fh:
                    text = fh.read()
                doc_id = os.path.splitext(fname)[0]
                add(doc_id, _title_from_markdown(text, doc_id), text, "seed")

        version = None
        if doc_store.enabled():
            try:
                entries, version = doc_store.load_all()
                for e in entries:
                    if e.get("deleted"):
                        documents.pop(e["id"], None)
                        chunks.pop(e["id"], None)
                    elif e.get("text"):
                        add(e["id"], e.get("title") or e["id"], e["text"], "upload")
            except doc_store.DocStoreError as exc:
                print(f"[store] couldn't load stored documents: {exc}")
                if self.index is not None:
                    return  # keep what this copy already has; the next sync retries
                version = None  # first load: serve the built-in handbook for now

        flat = [c for doc_id in documents for c in chunks[doc_id]]
        index = rag.HybridIndex(flat)
        self.documents, self.chunks, self.index = documents, flat, index
        self.docs_version = version
        self._checked = time.monotonic()

    def sync(self, force: bool = False) -> None:
        """Reload whatever another copy of the API changed.

        Asks storage for the two version counters at most every SYNC_SECONDS
        and reloads documents and/or app data only when theirs moved on.
        """
        if not kv.enabled():
            return
        if not force and time.monotonic() - self._checked < SYNC_SECONDS:
            return
        if not self._sync_lock.acquire(blocking=force):
            return  # another request is already checking
        try:
            self._checked = time.monotonic()
            try:
                docs_v, state_v = kv.pipeline([["GET", doc_store.VERSION_KEY], ["GET", st.VERSION_KEY]])
            except kv.KVError as exc:
                print(f"[store] sync skipped: {exc}")
                return
            if force or int(docs_v or 0) != self.docs_version:
                self._load_documents()
            if force or int(state_v or 0) != self.state_version:
                try:
                    self._load_state()
                except kv.KVError as exc:
                    print(f"[store] couldn't reload app data: {exc}")
        finally:
            self._sync_lock.release()

    sync_documents = sync  # older name

    # ── app data in storage ───────────────────────────────────────────────────
    def _snapshot(self) -> List[list]:
        """Commands that write all current app data (used once, for the demo data)."""
        self._task_pos = {t["id"]: float(i) for i, t in enumerate(self.tasks)}
        ops = [st.put(st.TASKS, t["id"], t, self._task_pos[t["id"]]) for t in self.tasks]
        n = 0
        for task_id, entries in self.activity.items():
            for e in entries:
                ops.append(st.put(st.ACTIVITY, f"{task_id}:{e['id']}", e, n))
                n += 1
        ops += [st.put(st.QUESTIONS, q.id, q.model_dump(), _created_pos(q.created_at)) for q in self.questions]
        ops += [st.put(st.GAPS, g.id, g.model_dump(), _created_pos(g.created_at)) for g in self.gaps]
        return ops

    def _load_state(self) -> None:
        """Replace the in-memory app data with what storage holds."""
        stored, version = st.load()
        rows = {key: [data for _, data in items] for key, items in stored.items()}

        def by_task(items: List[dict]) -> Dict[str, List[dict]]:
            out: Dict[str, List[dict]] = {}
            for item in items:
                out.setdefault(item["task_id"], []).append(item)
            return out

        # File bytes are fetched on download; keep any this copy already has.
        cached = {a["id"]: a["data"] for items in self.attachments.values() for a in items if a.get("data")}
        attachments = by_task(rows[st.ATTACHMENTS])
        for items in attachments.values():
            for a in items:
                if a["id"] in cached:
                    a["data"] = cached[a["id"]]

        added = [r for r in rows[st.PEOPLE] if r.get("employee")]
        for r in added:
            if r.get("account"):
                auth.register_account(r["account"])

        self.tasks = rows[st.TASKS]
        self._task_pos = {t["id"]: pos for pos, t in stored[st.TASKS]}
        self.comments = by_task(rows[st.COMMENTS])
        self.activity = by_task(rows[st.ACTIVITY])
        self.attachments = attachments
        self.questions = [EscalatedQuestion(**q) for q in reversed(rows[st.QUESTIONS])]  # newest first
        self.gaps = [Gap(**g) for g in reversed(rows[st.GAPS])]
        # A saved row with a seeded new hire's id is an admin's edit of them.
        saved = {r["employee"]["id"]: r["employee"] for r in added}
        seed_ids = {e["id"] for e in self._seed_employees}
        self.employees = ([saved.get(e["id"], e) for e in self._seed_employees]
                          + [r["employee"] for r in added if r["employee"]["id"] not in seed_ids])
        self.state_version = version

    @contextmanager
    def _changes(self):
        """Group the storage writes of one action into a single request."""
        outer = getattr(self._pending, "ops", None) is None
        if outer:
            self._pending.ops = []
        try:
            yield
            if outer and self._pending.ops:
                self._commit(self._pending.ops)
        finally:
            if outer:
                self._pending.ops = None

    def _queue(self, *commands: list) -> None:
        if self._seeding or not kv.enabled():
            return
        ops = getattr(self._pending, "ops", None)
        if ops is None:
            self._commit(list(commands))
        else:
            ops.extend(commands)

    def _commit(self, ops: List[list]) -> None:
        before = self.state_version
        try:
            version = st.commit(ops)
        except kv.KVError:
            # The change is only in this copy's memory: reload from storage
            # on the next request so it doesn't look saved. The caller gets a 503.
            self.state_version = None
            self._checked = 0.0
            raise
        # If nobody else wrote in between, this copy is current; otherwise
        # leave the old number so the next sync reloads.
        if before is not None and version == before + 1:
            self.state_version = version

    @staticmethod
    def _pos() -> float:
        return time.time()

    # ── people lookups ────────────────────────────────────────────────────────
    def employee_by_id(self, emp_id: str) -> Optional[dict]:
        return next((e for e in self.employees if e["id"] == emp_id), None)

    def mentor_by_id(self, mentor_id: str) -> Optional[dict]:
        return next((m for m in self.mentors if m["id"] == mentor_id), None)

    def mentees_for_mentor(self, mentor_id: str) -> List[dict]:
        return [e for e in self.employees if e.get("mentor_id") == mentor_id]

    def add_employee(self, emp: dict, account: Optional[dict] = None) -> dict:
        """Add a new hire, and their login if `account` is given."""
        self._queue(st.put(st.PEOPLE, emp["id"], {"employee": emp, "account": account}, self._pos()))
        self.employees.append(emp)
        if account:
            auth.register_account(account)
        return emp

    def update_employee(self, emp_id: str, changes: dict, account: dict) -> Optional[dict]:
        """Change a new hire's details and login. Their open questions follow a new mentor."""
        i = next((n for n, e in enumerate(self.employees) if e["id"] == emp_id), None)
        if i is None:
            return None
        before = self.employees[i]
        emp = {**before, **changes}
        with self._changes():
            self._queue(st.put(st.PEOPLE, emp_id, {"employee": emp, "account": account}, self._pos()))
            for q in self.questions_for_mentee(emp_id):
                moved = q.status == "open" and q.mentor_id != emp["mentor_id"]
                if moved or q.mentee_name != emp["name"]:
                    q.mentee_name = emp["name"]
                    if moved:
                        q.mentor_id = emp["mentor_id"]
                    self._save_question(q)
        self.employees[i] = emp  # a new dict, so the seed data stays untouched
        auth.register_account(account)
        return emp

    # ── tasks ─────────────────────────────────────────────────────────────────
    def tasks_for(self, emp_id: str) -> List[dict]:
        return [t for t in self.tasks if t.get("assigned_to") == emp_id]

    def task_by_id(self, task_id: str) -> Optional[dict]:
        return next((t for t in self.tasks if t.get("id") == task_id), None)

    def add_task(self, task: dict) -> dict:
        task.setdefault("id", f"task-{uuid.uuid4().hex[:8]}")
        pos = self._pos()
        with self._changes():
            self._queue(st.put(st.TASKS, task["id"], task, pos))
            self._task_pos[task["id"]] = pos
            self.tasks.append(task)
            self.log(task["id"], task.get("assigned_by"), task.get("assigned_by_name"), "created", "created this task")
        return task

    def add_tasks(self, tasks: List[dict]) -> List[dict]:
        with self._changes():
            return [self.add_task(t) for t in tasks]

    def update_task_status(self, task_id: str, status: str, actor: Optional[dict] = None) -> Optional[dict]:
        t = self.task_by_id(task_id)
        if not t:
            return None
        before = t.get("status") or "pending"
        if before == status:
            return t
        with self._changes():
            self._queue(st.put(st.TASKS, task_id, {**t, "status": status}, self._task_pos.get(task_id, self._pos())))
            t["status"] = status
            self.log(task_id, (actor or {}).get("id"), (actor or {}).get("name"), "status",
                     f"moved this to {STATUS_LABELS.get(status, status)}", frm=before, to=status)
        return t


    def delete_task(self, task_id: str) -> bool:
        for i, t in enumerate(self.tasks):
            if t.get("id") == task_id:
                ops = [st.drop(st.TASKS, task_id)]
                for key, bucket in ((st.COMMENTS, self.comments), (st.ACTIVITY, self.activity),
                                    (st.ATTACHMENTS, self.attachments)):
                    fields = [f"{task_id}:{x['id']}" for x in bucket.get(task_id, [])]
                    if fields:
                        ops.append(st.drop(key, *fields))
                files = [a["id"] for a in self.attachments.get(task_id, [])]
                if files:
                    ops.append(st.drop(st.FILES, *files))
                self._queue(*ops)
                del self.tasks[i]
                for bucket in (self.comments, self.attachments, self.activity):
                    bucket.pop(task_id, None)
                return True
        return False

    # ── task collaboration: activity, comments, attachments ──────────────────
    def _name(self, person_id: Optional[str]) -> Optional[str]:
        p = self.employee_by_id(person_id or "") or self.mentor_by_id(person_id or "")
        return p.get("name") if p else None

    def log(self, task_id: str, actor_id: Optional[str], actor_name: Optional[str], kind: str, text: str,
            at: Optional[str] = None, **extra) -> dict:
        entry = {"id": f"act-{uuid.uuid4().hex[:8]}", "task_id": task_id, "kind": kind, "text": text,
                 "actor_id": actor_id, "actor_name": actor_name or "Someone", "at": at or _now(), **extra}
        self._queue(st.put(st.ACTIVITY, f"{task_id}:{entry['id']}", entry, self._pos()))
        self.activity.setdefault(task_id, []).append(entry)
        return entry

    def activity_for(self, task_id: str) -> List[dict]:
        return sorted(self.activity.get(task_id, []), key=lambda e: e["at"])

    def comments_for(self, task_id: str) -> List[dict]:
        return list(self.comments.get(task_id, []))

    def add_comment(self, task_id: str, author: dict, body: str, mentions: List[dict]) -> dict:
        c = {"id": f"c-{uuid.uuid4().hex[:8]}", "task_id": task_id, "body": body, "created_at": _now(),
             "author_id": author["id"], "author_name": author["name"], "author_role": author["role"],
             "mentions": [{"id": m["id"], "name": m["name"]} for m in mentions]}
        names = ", ".join(m["name"] for m in mentions)
        with self._changes():
            self._queue(st.put(st.COMMENTS, f"{task_id}:{c['id']}", c, self._pos()))
            self.comments.setdefault(task_id, []).append(c)
            self.log(task_id, author["id"], author["name"], "comment",
                     f"commented and mentioned {names}" if mentions else "commented",
                     comment_id=c["id"], mentions=c["mentions"])
        return c

    def delete_comment(self, task_id: str, comment_id: str, actor: dict) -> bool:
        items = self.comments.get(task_id, [])
        for i, c in enumerate(items):
            if c["id"] == comment_id:
                with self._changes():
                    self._queue(st.drop(st.COMMENTS, f"{task_id}:{comment_id}"))
                    del items[i]
                    self.log(task_id, actor["id"], actor["name"], "comment_deleted", "deleted a comment")
                return True
        return False

    def attachments_for(self, task_id: str) -> List[dict]:
        return [{k: v for k, v in a.items() if k != "data"} for a in self.attachments.get(task_id, [])]

    def add_attachment(self, task_id: str, uploader: dict, name: str, content_type: str, data: bytes) -> dict:
        a = {"id": f"f-{uuid.uuid4().hex[:8]}", "task_id": task_id, "name": name, "size": len(data),
             "content_type": content_type, "data": data, "created_at": _now(),
             "uploaded_by": uploader["id"], "uploaded_by_name": uploader["name"]}
        meta = {k: v for k, v in a.items() if k != "data"}
        with self._changes():
            self._queue(st.put_file(a["id"], data), st.put(st.ATTACHMENTS, f"{task_id}:{a['id']}", meta, self._pos()))
            self.attachments.setdefault(task_id, []).append(a)
            self.log(task_id, uploader["id"], uploader["name"], "attachment", f"attached {name}", attachment_id=a["id"])
        return meta

    def attachment(self, task_id: str, attachment_id: str) -> Optional[dict]:
        """The file with its bytes; fetched from storage the first time this copy needs them."""
        a = next((a for a in self.attachments.get(task_id, []) if a["id"] == attachment_id), None)
        if a is not None and a.get("data") is None and kv.enabled():
            data = st.get_file(attachment_id)
            if data is None:
                return None
            a["data"] = data
        return a

    def delete_attachment(self, task_id: str, attachment_id: str, actor: dict) -> bool:
        items = self.attachments.get(task_id, [])
        for i, a in enumerate(items):
            if a["id"] == attachment_id:
                with self._changes():
                    self._queue(st.drop(st.ATTACHMENTS, f"{task_id}:{attachment_id}"), st.drop(st.FILES, attachment_id))
                    del items[i]
                    self.log(task_id, actor["id"], actor["name"], "attachment_removed", f"removed {a['name']}")
                return True
        return False

    def task_progress(self, emp_id: str) -> int:
        ts = self.tasks_for(emp_id)
        if not ts:
            return 0
        done = sum(1 for t in ts if t.get("status") == "done")
        return round(100 * done / len(ts))

    # ── escalated questions (mentor human-in-the-loop) ────────────────────────
    def add_question(self, question: str, mentee_id, mentee_name, mentor_id, reason, gap_id) -> EscalatedQuestion:
        q = EscalatedQuestion(
            id=f"q-{uuid.uuid4().hex[:8]}", question=question, mentee_id=mentee_id,
            mentee_name=mentee_name, mentor_id=mentor_id, reason=reason, gap_id=gap_id,
            status="open", created_at=_now(),
        )
        self._queue(st.put(st.QUESTIONS, q.id, q.model_dump(), self._pos()))
        self.questions.insert(0, q)
        return q

    def _save_question(self, q: EscalatedQuestion) -> None:
        self._queue(st.put(st.QUESTIONS, q.id, q.model_dump(), _created_pos(q.created_at)))

    def _save_gap(self, g: Gap) -> None:
        self._queue(st.put(st.GAPS, g.id, g.model_dump(), _created_pos(g.created_at)))

    def questions_for_mentor(self, mentor_id: str) -> List[EscalatedQuestion]:
        return [q for q in self.questions if q.mentor_id == mentor_id]

    def questions_for_mentee(self, mentee_id: str) -> List[EscalatedQuestion]:
        return [q for q in self.questions if q.mentee_id == mentee_id]

    def answer_question(self, qid: str, answer: str) -> Optional[EscalatedQuestion]:
        for q in self.questions:
            if q.id == qid:
                with self._changes():
                    q.answer = answer
                    q.status = "answered"
                    q.closed_at = _now()
                    self._save_question(q)
                    if q.gap_id:
                        self.resolve_gap(q.gap_id)
                return q
        return None

    def dismiss_question(self, qid: str, reason: str, note: str, by_name: str) -> Optional[EscalatedQuestion]:
        """Close a question as not relevant. Its gap is dropped too: it isn't missing from the docs."""
        for q in self.questions:
            if q.id == qid:
                with self._changes():
                    q.status = "dismissed"
                    q.dismiss_reason, q.dismiss_note = reason, note
                    q.closed_by_name, q.closed_at = by_name, _now()
                    self._save_question(q)
                    for g in self.gaps:
                        if g.id == q.gap_id:
                            g.status = "dismissed"
                            self._save_gap(g)
                return q
        return None

    # ── documents ─────────────────────────────────────────────────────────────
    @property
    def documents_persist(self) -> bool:
        return doc_store.enabled()

    def add_document(self, doc_id: str, title: str, text: str) -> DocumentMeta:
        """Raises doc_store.DocStoreError if storage is configured but the save fails."""
        if doc_store.enabled():
            doc_store.save(doc_id, title, text)
            with self._sync_lock:
                self._load_documents()
            if doc_id not in self.documents:  # saved, but the reload failed
                self._ingest(doc_id, title, text, source="upload")
                self._rebuild_index()
        else:
            self._ingest(doc_id, title, text, source="upload")
            self._rebuild_index()
        return self.document_meta(doc_id)

    def delete_document(self, doc_id: str) -> bool:
        """Raises doc_store.DocStoreError if storage is configured but the change fails."""
        if doc_id not in self.documents:
            return False
        if doc_store.enabled():
            doc_store.remove(doc_id, built_in=self.documents[doc_id]["source"] == "seed")
            with self._sync_lock:
                self._load_documents()
            return True
        del self.documents[doc_id]
        self.chunks = [c for c in self.chunks if c["doc_id"] != doc_id]
        self._rebuild_index()
        return True

    def document_meta(self, doc_id: str) -> DocumentMeta:
        d = self.documents[doc_id]
        n = sum(1 for c in self.chunks if c["doc_id"] == doc_id)
        return DocumentMeta(id=d["id"], title=d["title"], chunks=n, source=d["source"])

    def list_documents(self) -> List[DocumentMeta]:
        return [self.document_meta(doc_id) for doc_id in self.documents]

    # ── gaps ──────────────────────────────────────────────────────────────────
    def add_gap(self, question: str, reason: str, asked_by, role) -> Gap:
        gap = Gap(id=f"gap-{uuid.uuid4().hex[:8]}", question=question, asked_by=asked_by,
                  role=role, reason=reason, status="routed", created_at=_now())
        self._save_gap(gap)
        self.gaps.insert(0, gap)
        return gap

    def resolve_gap(self, gap_id: str) -> bool:
        for g in self.gaps:
            if g.id == gap_id:
                g.status = "resolved"
                self._save_gap(g)
                return True
        return False


def _created_pos(created_at: Optional[str]) -> float:
    """Sort key for records ordered by when they were created."""
    try:
        return datetime.fromisoformat(created_at).timestamp()
    except (TypeError, ValueError):
        return 0.0


def _title_from_markdown(text: str, fallback: str) -> str:
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("# "):
            return line[2:].strip()
    return fallback.replace("-", " ").title()


_store: Optional[Store] = None


def get_store() -> Store:
    global _store
    if _store is None:
        _store = Store()
    else:
        # Pick up whatever another copy of the API changed.
        _store.sync()
    return _store
