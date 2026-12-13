"""FastAPI application: auth + role-scoped endpoints over the RAG store and agents.

Three roles (admin / mentor / mentee) authenticate with signed tokens. Endpoints
are gated and data is scoped by role. Exposed as an ASGI `app`.
Local: `uvicorn api.index:app --port 8000 --reload`; on Vercel it's a function.
"""
import io
import os
import uuid
from typing import List, Optional

import re
from urllib.parse import quote

from fastapi import Depends, FastAPI, File, Header, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import agent, auth, doc_store, kv, llm, rag, quality_rules
from .models import (
    AddCommentRequest,
    AddEmployeeRequest,
    UpdateEmployeeRequest,
    AnswerQuestionRequest,
    DismissQuestionRequest,
    ForwardRequest,
    AssignTaskRequest,
    ChatRequest,
    ChatResponse,
    Citation,
    GenerateForMenteeRequest,
    LoginRequest,
    LoginResponse,
    Task,
    UpdateTaskStatusRequest,
    User,
)
from .store import get_store

VERSION = "0.3.0"

app = FastAPI(title="OnboardCopilot API", version=VERSION)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(kv.KVError)
def storage_unavailable(request, exc):
    # The change wasn't saved, so say so instead of failing with a bare 500.
    print(f"[storage] {request.method} {request.url.path}: {exc}")
    return JSONResponse(status_code=503, content={"detail": "Couldn't save that just now. Try again in a minute."})


# ─── auth dependencies ────────────────────────────────────────────────────────
def current_user(authorization: Optional[str] = Header(None)) -> User:
    get_store()  # loads new hires another copy of the API added, so their tokens resolve
    token = authorization[7:] if authorization and authorization.lower().startswith("bearer ") else None
    user = auth.user_from_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user


def require(*roles):
    def dep(user: User = Depends(current_user)) -> User:
        if roles and user.role not in roles:
            raise HTTPException(status_code=403, detail="Forbidden for role '%s'" % user.role)
        return user
    return dep


def _with_counts(store, tasks: List[dict]) -> List[dict]:
    """Tasks for a board, with how many comments and files each one has."""
    return [{**t, "comment_count": len(store.comments.get(t["id"], [])),
             "attachment_count": len(store.attachments.get(t["id"], []))} for t in tasks]


def _mentee_view(store, emp: dict) -> dict:
    ts = store.tasks_for(emp["id"])
    open_qs = sum(1 for q in store.questions_for_mentee(emp["id"]) if q.status == "open")
    return {
        **emp,
        "progress": store.task_progress(emp["id"]),
        "tasks_total": len(ts),
        "tasks_done": sum(1 for t in ts if t.get("status") == "done"),
        "open_questions": open_qs,
    }


# ─── public ───────────────────────────────────────────────────────────────────
@app.get("/api/health")
def health():
    store = get_store()
    return {
        "status": "ok",
        "version": VERSION,
        "documents": len(store.documents),
        "chunks": len(store.chunks),
        "document_storage": "upstash" if store.documents_persist else "memory",
        "data_storage": "upstash" if kv.enabled() else "memory",
        "dense_embeddings": bool(store.index and store.index.dense_enabled),
        "llm_provider": llm.provider(),
        "llm_models": llm.model_names(),
        "llm_key": llm.has_key(),
        "gemini_key": llm.has_gemini_key(),
        "confidence_threshold": agent.CONFIDENCE_THRESHOLD,
    }


@app.post("/api/auth/login", response_model=LoginResponse)
def login(req: LoginRequest):
    get_store()  # same as current_user: new hires may have been added elsewhere
    user = auth.authenticate(req.email, req.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return LoginResponse(token=auth.make_token(user.id), user=user)


@app.get("/api/auth/me", response_model=User)
def me(user: User = Depends(current_user)):
    return user


# ─── chat (OnboardBot) — any authenticated user ───────────────────────────────
FORWARD_TOKEN_SECONDS = 2 * 3600


@app.post("/api/chat", response_model=ChatResponse)
def chat(req: ChatRequest, user: User = Depends(current_user)):
    if not llm.has_key():
        raise HTTPException(status_code=503, detail=f"{llm.key_env_name()} is not set on the server.")
    emp = get_store().employee_by_id(user.id) or {}
    # Identity comes from the session, not the request body (no spoofing).
    result = agent.run_onboardbot(
        question=req.question, role=user.role, team=user.team, employee_id=user.id, asker_name=user.name,
        history=[t.model_dump() for t in req.history], job_title=emp.get("role"),
    )
    token = None
    if result.get("can_forward") and result.get("forward_question"):
        token = auth.sign({"typ": "forward", "uid": user.id, "q": result["forward_question"],
                           "r": result.get("forward_reason") or ""}, FORWARD_TOKEN_SECONDS)
    return ChatResponse(
        answer=result.get("answer", ""),
        citations=[Citation(**c) for c in result.get("citations", [])],
        confidence=result.get("confidence", 0.0),
        escalated=False,
        routed_to=result.get("routed_to"),
        declined=result.get("category") if result.get("category") in ("off_topic", "injection") else None,
        needs_details=bool(result.get("needs_details")),
        forward_question=result.get("forward_question") if token else None,
        forward_token=token,
        trace=result.get("trace", []),
    )


@app.post("/api/chat/forward")
def forward_question(req: ForwardRequest, user: User = Depends(current_user)):
    """Send a question to the mentor, after the new hire said yes to the chat's offer.

    Only questions the chat itself offered can be sent: the token is signed by
    the server and names the user and the exact question.
    """
    data = auth.verify(req.token)
    if not data or data.get("typ") != "forward" or data.get("uid") != user.id:
        raise HTTPException(status_code=400, detail="This offer has expired. Ask the question again.")
    sent = agent.forward_to_mentor(data["q"], data.get("r") or "", user.id, user.role)
    if not sent:
        raise HTTPException(status_code=400, detail="You don't have a mentor to send this to.")
    return {"escalated": True, **sent}


@app.get("/api/search")
def search(q: str, k: int = 6, user: User = Depends(current_user)):
    store = get_store()
    hits = rag.retrieve_candidates(store.index, q, k=k)
    return {
        "query": q,
        "mode": "hybrid" if (store.index and store.index.dense_enabled) else "bm25",
        "results": [
            {"chunk_id": c["chunk_id"], "doc_title": c["doc_title"], "heading": c["heading"],
             "score": c.get("retrieval_score", 0.0), "snippet": c["text"][:200]}
            for c in hits
        ],
    }


# ─── mentee ───────────────────────────────────────────────────────────────────
@app.get("/api/my/overview")
def my_overview(user: User = Depends(require("mentee"))):
    store = get_store()
    mentor = store.mentor_by_id(user.mentor_id) if user.mentor_id else None
    return {
        "tasks": _with_counts(store, store.tasks_for(user.id)),
        "progress": store.task_progress(user.id),
        "mentor": mentor,
        "questions": [q.model_dump() for q in store.questions_for_mentee(user.id)],
    }


@app.post("/api/my/tasks/{task_id}/status")
def update_my_task(task_id: str, req: UpdateTaskStatusRequest, user: User = Depends(require("mentee"))):
    store = get_store()
    task = next((t for t in store.tasks if t.get("id") == task_id), None)
    if not task or task.get("assigned_to") != user.id:
        raise HTTPException(status_code=404, detail="Task not found")
    store.update_task_status(task_id, req.status, user.model_dump())
    return task


# ─── mentor ───────────────────────────────────────────────────────────────────
@app.get("/api/mentor/overview")
def mentor_overview(user: User = Depends(require("mentor"))):
    store = get_store()
    mentees = []
    for e in store.mentees_for_mentor(user.id):
        mv = _mentee_view(store, e)
        mv["tasks"] = _with_counts(store, store.tasks_for(e["id"]))  # full list so the mentor can manage them
        mentees.append(mv)
    return {
        "mentees": mentees,
        "questions": [q.model_dump() for q in store.questions_for_mentor(user.id)],
    }


def _guard_mentee(store, mentor: User, mentee_id: str) -> dict:
    emp = store.employee_by_id(mentee_id)
    if not emp or emp.get("mentor_id") != mentor.id:
        raise HTTPException(status_code=403, detail="Not your mentee")
    return emp


@app.post("/api/mentor/assign-task", response_model=Task)
def assign_task(req: AssignTaskRequest, user: User = Depends(require("mentor"))):
    store = get_store()
    emp = _guard_mentee(store, user, req.mentee_id)
    title = quality_rules.normalise(req.title)
    problem = quality_rules.title_problem(title, (t.get("title", "") for t in store.tasks_for(emp["id"])))
    if problem:
        raise HTTPException(status_code=422, detail={"message": problem, "field": "title"})
    if llm.has_key():
        verdict = agent.check_task_title(title, req.description, emp.get("role"), emp.get("team"))
        if not verdict["valid"]:
            raise HTTPException(status_code=422, detail={
                "message": verdict["reason"] or "That doesn’t read like an onboarding task. Describe something the new hire can do.",
                "suggestion": verdict["suggestion"],
                "field": "title",
            })
    task = store.add_task({
        "title": title, "description": req.description, "category": req.category,
        "estimated_time": req.estimated_time, "status": "pending",
        "assigned_to": req.mentee_id, "assigned_by": user.id, "assigned_by_name": user.name,
    })
    return Task(**task)


@app.post("/api/mentor/generate-tasks")
def generate_tasks(req: GenerateForMenteeRequest, user: User = Depends(require("mentor"))):
    if not llm.has_key():
        raise HTTPException(status_code=503, detail=f"{llm.key_env_name()} is not set on the server.")
    store = get_store()
    emp = _guard_mentee(store, user, req.mentee_id)
    role = (req.prompt or emp.get("role") or "new hire")
    tasks, message = agent.build_plan(name=emp["name"], role=role, team=emp.get("team"))
    added = []
    for t in tasks:
        d = t.model_dump()
        d.update({"assigned_to": emp["id"], "assigned_by": user.id, "assigned_by_name": user.name, "status": "pending"})
        added.append(store.add_task(d))
    return {"message": message, "tasks": added}


def _guard_mentor_task(store, mentor: User, task_id: str) -> dict:
    task = next((t for t in store.tasks if t.get("id") == task_id), None)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    emp = store.employee_by_id(task.get("assigned_to") or "")
    if not emp or emp.get("mentor_id") != mentor.id:
        raise HTTPException(status_code=403, detail="Not your mentee's task")
    return task


@app.post("/api/mentor/tasks/{task_id}/status")
def mentor_update_task(task_id: str, req: UpdateTaskStatusRequest, user: User = Depends(require("mentor"))):
    store = get_store()
    _guard_mentor_task(store, user, task_id)
    return store.update_task_status(task_id, req.status, user.model_dump())


@app.delete("/api/mentor/tasks/{task_id}")
def mentor_delete_task(task_id: str, user: User = Depends(require("mentor"))):
    store = get_store()
    _guard_mentor_task(store, user, task_id)
    store.delete_task(task_id)
    return {"deleted": task_id}


# ─── task details: comments, mentions, attachments, history ───────────────────
# Shared by every role. A task is visible to the new hire it's assigned to,
# that new hire's mentor, and admins; anyone else gets a 404.
ATTACH_MAX_BYTES = 4 * 1024 * 1024  # Vercel caps request bodies at 4.5 MB
ATTACH_MAX_PER_TASK = 10
ATTACH_TYPES = {
    ".pdf", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".txt", ".md", ".csv",
    ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".zip",
}
ROLE_LABEL = {"mentee": "New hire", "mentor": "Mentor", "admin": "Admin"}


def _task_for(store, user: User, task_id: str) -> dict:
    task = store.task_by_id(task_id)
    if task:
        if user.role == "admin" or (user.role == "mentee" and task.get("assigned_to") == user.id):
            return task
        emp = store.employee_by_id(task.get("assigned_to") or "")
        if user.role == "mentor" and emp and emp.get("mentor_id") == user.id:
            return task
    raise HTTPException(status_code=404, detail="Task not found")


def _task_people(store, task: dict) -> List[dict]:
    """Everyone who can see the task, so everyone who can be mentioned on it."""
    emp = store.employee_by_id(task.get("assigned_to") or "") or {}
    ids = {emp.get("id"), emp.get("mentor_id")}
    people = [u for u in auth.all_users() if u["id"] in ids or u["role"] == "admin"]
    order = {"mentee": 0, "mentor": 1, "admin": 2}
    return [
        {"id": u["id"], "name": u["name"], "role": u["role"], "role_label": ROLE_LABEL.get(u["role"], u["role"]),
         "initials": u.get("initials") or "".join(p[:1] for p in u["name"].split()[:2]).upper()}
        for u in sorted(people, key=lambda u: order.get(u["role"], 9))
    ]


def _task_detail(store, task: dict) -> dict:
    emp = store.employee_by_id(task.get("assigned_to") or "") or {}
    return {
        "task": task,
        "assignee": {"id": emp.get("id"), "name": emp.get("name"), "role": emp.get("role"), "team": emp.get("team")},
        "people": _task_people(store, task),
        "comments": store.comments_for(task["id"]),
        "attachments": store.attachments_for(task["id"]),
        "activity": store.activity_for(task["id"]),
    }


@app.get("/api/tasks/{task_id}")
def task_detail(task_id: str, user: User = Depends(current_user)):
    store = get_store()
    return _task_detail(store, _task_for(store, user, task_id))


@app.post("/api/tasks/{task_id}/status")
def task_set_status(task_id: str, req: UpdateTaskStatusRequest, user: User = Depends(current_user)):
    store = get_store()
    task = _task_for(store, user, task_id)
    store.update_task_status(task["id"], req.status, user.model_dump())
    return _task_detail(store, task)


@app.post("/api/tasks/{task_id}/comments")
def task_add_comment(task_id: str, req: AddCommentRequest, user: User = Depends(current_user)):
    store = get_store()
    task = _task_for(store, user, task_id)
    body = req.body.strip()
    if not body:
        raise HTTPException(status_code=422, detail={"message": "Write a comment before posting.", "field": "body"})
    # Keep only mentions of people on this task whose @Name is still in the text.
    people = {p["id"]: p for p in _task_people(store, task)}
    mentions = [people[i] for i in dict.fromkeys(req.mentions) if i in people and f"@{people[i]['name']}" in body]
    store.add_comment(task["id"], user.model_dump(), body, mentions)
    return _task_detail(store, task)


@app.delete("/api/tasks/{task_id}/comments/{comment_id}")
def task_delete_comment(task_id: str, comment_id: str, user: User = Depends(current_user)):
    store = get_store()
    task = _task_for(store, user, task_id)
    c = next((c for c in store.comments_for(task["id"]) if c["id"] == comment_id), None)
    if not c:
        raise HTTPException(status_code=404, detail="Comment not found")
    if c["author_id"] != user.id:
        raise HTTPException(status_code=403, detail="You can only delete your own comments.")
    store.delete_comment(task["id"], comment_id, user.model_dump())
    return _task_detail(store, task)


@app.post("/api/tasks/{task_id}/attachments")
async def task_add_attachment(task_id: str, file: UploadFile = File(...), user: User = Depends(current_user)):
    store = get_store()
    task = _task_for(store, user, task_id)
    name = re.sub(r"[\x00-\x1f/\\]", "", os.path.basename(file.filename or "")).strip()[:120] or "file"
    ext = os.path.splitext(name)[1].lower()
    if ext not in ATTACH_TYPES:
        raise HTTPException(status_code=422, detail={
            "message": "That file type can’t be attached. Use a PDF, image, Office file, text, CSV or ZIP.", "field": "file"})
    if len(store.attachments_for(task["id"])) >= ATTACH_MAX_PER_TASK:
        raise HTTPException(status_code=422, detail={
            "message": f"A task can hold up to {ATTACH_MAX_PER_TASK} files. Remove one first.", "field": "file"})
    data = await file.read(ATTACH_MAX_BYTES + 1)
    if len(data) > ATTACH_MAX_BYTES:
        raise HTTPException(status_code=413, detail={"message": "Files can be up to 4 MB.", "field": "file"})
    if not data:
        raise HTTPException(status_code=422, detail={"message": "That file is empty.", "field": "file"})
    store.add_attachment(task["id"], user.model_dump(), name, file.content_type or "application/octet-stream", data)
    return _task_detail(store, task)


@app.get("/api/tasks/{task_id}/attachments/{attachment_id}")
def task_download_attachment(task_id: str, attachment_id: str, user: User = Depends(current_user)):
    store = get_store()
    task = _task_for(store, user, task_id)
    a = store.attachment(task["id"], attachment_id)
    if not a:
        raise HTTPException(status_code=404, detail="File not found")
    # Always a download, never rendered inline, so an uploaded file can't run as a page.
    return Response(content=a["data"], media_type="application/octet-stream", headers={
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(a['name'])}",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
    })


@app.delete("/api/tasks/{task_id}/attachments/{attachment_id}")
def task_delete_attachment(task_id: str, attachment_id: str, user: User = Depends(current_user)):
    store = get_store()
    task = _task_for(store, user, task_id)
    a = store.attachment(task["id"], attachment_id)
    if not a:
        raise HTTPException(status_code=404, detail="File not found")
    if a["uploaded_by"] != user.id and user.role == "mentee":
        raise HTTPException(status_code=403, detail="Only the person who attached it or a mentor can remove this file.")
    store.delete_attachment(task["id"], attachment_id, user.model_dump())
    return _task_detail(store, task)


@app.post("/api/mentor/questions/{qid}/answer")
def answer_question(qid: str, req: AnswerQuestionRequest, user: User = Depends(require("mentor"))):
    store = get_store()
    q = next((x for x in store.questions if x.id == qid), None)
    if not q or q.mentor_id != user.id:
        raise HTTPException(status_code=404, detail="Question not found")
    if q.status != "open":
        raise HTTPException(status_code=409, detail="This question is already closed.")
    answer = (req.answer or "").strip()
    problem = quality_rules.answer_problem(answer, q.question)
    if problem:
        raise HTTPException(status_code=422, detail={"message": problem, "field": "answer"})
    if llm.has_key():
        verdict = agent.check_mentor_answer(q.question, answer)
        if not verdict["valid"]:
            raise HTTPException(status_code=422, detail={
                "message": verdict["reason"] or "Make the answer specific to the question and professional in tone.",
                "suggestion": verdict["suggestion"],
                "field": "answer",
            })
    store.answer_question(qid, answer)
    return q.model_dump()


@app.post("/api/mentor/questions/{qid}/dismiss")
def dismiss_question(qid: str, req: DismissQuestionRequest, user: User = Depends(require("mentor"))):
    """Close a question that isn't a real work question, with a reason the new hire sees."""
    store = get_store()
    q = next((x for x in store.questions if x.id == qid), None)
    if not q or q.mentor_id != user.id:
        raise HTTPException(status_code=404, detail="Question not found")
    if q.status != "open":
        raise HTTPException(status_code=409, detail="This question is already closed.")
    note = quality_rules.normalise(req.note)
    problem = quality_rules.reason_problem(note)
    if problem:
        raise HTTPException(status_code=422, detail={"message": problem, "field": "note"})
    store.dismiss_question(qid, req.reason, note, user.name)
    return q.model_dump()


# ─── admin ────────────────────────────────────────────────────────────────────
@app.get("/api/admin/overview")
def admin_overview(user: User = Depends(require("admin"))):
    store = get_store()
    return {
        "employees": [{**_mentee_view(store, e), "email": (auth.account(e["id"]) or {}).get("email", "")}
                      for e in store.employees],
        "mentors": store.mentors,
        "documents": [d.model_dump() for d in store.list_documents()],
        "gaps": [g.model_dump() for g in store.gaps],
        "questions": [q.model_dump() for q in store.questions],
        "retrieval": "hybrid" if (store.index and store.index.dense_enabled) else "bm25",
        "documents_persist": store.documents_persist,
    }


@app.post("/api/admin/employees")
def add_employee(req: AddEmployeeRequest, user: User = Depends(require("admin"))):
    store = get_store()
    if not store.mentor_by_id(req.mentor_id):
        raise HTTPException(status_code=400, detail="Unknown mentor")
    if auth.email_exists(req.email):
        raise HTTPException(status_code=400, detail="That email is already in use")
    initials = _initials(req.name)
    emp_id = f"emp-{uuid.uuid4().hex[:6]}"
    emp = {
        "id": emp_id, "name": req.name.strip(), "role": req.role, "team": req.team,
        "mentor_id": req.mentor_id, "initials": initials,
    }
    # Saved with a login so the new hire can sign in (demo password: password123).
    store.add_employee(emp, account={
        "id": emp_id, "name": req.name.strip(), "email": req.email, "role": "mentee",
        "team": req.team, "mentor_id": req.mentor_id, "initials": initials,
    })
    return _mentee_view(store, emp)


@app.patch("/api/admin/employees/{emp_id}")
def update_employee(emp_id: str, req: UpdateEmployeeRequest, user: User = Depends(require("admin"))):
    store = get_store()
    emp = store.employee_by_id(emp_id)
    if not emp:
        raise HTTPException(status_code=404, detail="New hire not found")
    name = " ".join(req.name.split())
    email = req.email.strip().lower()
    if not name:
        raise HTTPException(status_code=422, detail={"message": "Add their full name.", "field": "name"})
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail={"message": "Enter a work email like name@company.com.", "field": "email"})
    if not store.mentor_by_id(req.mentor_id):
        raise HTTPException(status_code=422, detail={"message": "Choose a mentor from the list.", "field": "mentor_id"})
    if auth.email_exists(email, except_id=emp_id):
        raise HTTPException(status_code=409, detail={"message": "Someone else already signs in with that email.", "field": "email"})
    team = (req.team or "").strip() or None
    changes = {"name": name, "role": req.role.strip() or "New Hire", "team": team,
               "mentor_id": req.mentor_id, "initials": _initials(name)}
    account = {**(auth.account(emp_id) or {"id": emp_id, "role": "mentee"}),
               "name": name, "email": email, "team": team, "mentor_id": req.mentor_id,
               "initials": changes["initials"]}
    updated = store.update_employee(emp_id, changes, account)
    return {**_mentee_view(store, updated), "email": email}


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _initials(name: str) -> str:
    parts = [p for p in name.strip().split() if p]
    return ((parts[0][:1] if parts else "") + (parts[-1][:1] if len(parts) > 1 else "")).upper() or "NH"


@app.get("/api/documents")
def list_documents(user: User = Depends(require("admin"))):
    return [d.model_dump() for d in get_store().list_documents()]


@app.post("/api/documents")
async def upload_document(file: UploadFile = File(...), user: User = Depends(require("admin"))):
    raw = await file.read()
    name = file.filename or "document"
    text = _extract_text(name, raw)
    if not text.strip():
        raise HTTPException(status_code=400, detail="Could not extract text from file.")
    if len(text.encode("utf-8")) > doc_store.MAX_TEXT_BYTES:
        raise HTTPException(status_code=413, detail="That document is too long. Split it into files under 1 MB of text.")
    doc_id = os.path.splitext(os.path.basename(name))[0].lower().replace(" ", "-")
    try:
        meta = get_store().add_document(doc_id, _title(text, doc_id), text)
    except doc_store.DocStoreError as exc:
        print(f"[documents] upload not saved: {exc}")
        raise HTTPException(status_code=503, detail="Couldn't save the document. Try again in a minute.")
    return meta.model_dump()


@app.delete("/api/documents/{doc_id}")
def delete_document(doc_id: str, user: User = Depends(require("admin"))):
    try:
        found = get_store().delete_document(doc_id)
    except doc_store.DocStoreError as exc:
        print(f"[documents] removal not saved: {exc}")
        raise HTTPException(status_code=503, detail="Couldn't remove the document. Try again in a minute.")
    if not found:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"deleted": doc_id}


@app.post("/api/gaps/{gap_id}/resolve")
def resolve_gap(gap_id: str, user: User = Depends(require("admin"))):
    if not get_store().resolve_gap(gap_id):
        raise HTTPException(status_code=404, detail="Gap not found.")
    return {"resolved": gap_id}


# ─── helpers ──────────────────────────────────────────────────────────────────
def _extract_text(name: str, raw: bytes) -> str:
    if name.lower().endswith(".pdf"):
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(raw))
            return "\n".join((page.extract_text() or "") for page in reader.pages)
        except Exception:
            return ""
    return raw.decode("utf-8", errors="ignore")


def _title(text: str, fallback: str) -> str:
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("# "):
            return line[2:].strip()
    return fallback.replace("-", " ").title()
