"""Pydantic request/response schemas and internal data shapes.

The contract between the FastAPI layer, the LangGraph agents, and the React
frontend. Auth is stateless (signed tokens), so no server-side session store is
needed — important on Vercel's serverless runtime.
"""
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


# ─── Auth & users ─────────────────────────────────────────────────────────────
class User(BaseModel):
    id: str
    name: str
    email: str
    role: str  # admin | mentor | mentee
    team: Optional[str] = None
    mentor_id: Optional[str] = None
    initials: str = ""


class LoginRequest(BaseModel):
    email: str
    password: str


class LoginResponse(BaseModel):
    token: str
    user: User


# ─── Retrieval ────────────────────────────────────────────────────────────────
class Citation(BaseModel):
    chunk_id: str
    doc_id: str
    doc_title: str
    heading: str
    snippet: str
    score: float = 0.0


# ─── Chat (OnboardBot) ────────────────────────────────────────────────────────
class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=4000)


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    # The recent conversation, oldest first; only the last few turns are used.
    history: List[ChatTurn] = Field(default_factory=list, max_length=20)
    # Context is normally derived from the logged-in user; these are optional overrides.
    role: Optional[str] = None
    team: Optional[str] = None
    employee_id: Optional[str] = None


class ChatResponse(BaseModel):
    answer: str
    citations: List[Citation] = Field(default_factory=list)
    confidence: float = 0.0
    escalated: bool = False
    gap_id: Optional[str] = None
    question_id: Optional[str] = None
    routed_to: Optional[str] = None  # mentor name, when escalated
    declined: Optional[str] = None  # off_topic | injection, when the bot turned it away
    needs_details: bool = False  # the bot asked a question before answering
    # When the handbook can't answer: the question the bot offers to send to
    # the mentor, and a signed token that lets the chat send exactly that.
    forward_question: Optional[str] = None
    forward_token: Optional[str] = None
    trace: List[str] = Field(default_factory=list)


class ForwardRequest(BaseModel):
    token: str = Field(..., max_length=4000)


# ─── Tasks ────────────────────────────────────────────────────────────────────
class Task(BaseModel):
    id: Optional[str] = None
    title: str
    description: str
    category: str = "General"
    estimated_time: str = "30 min"
    citation: Optional[Citation] = None
    status: str = "pending"  # pending | in-progress | done
    assigned_to: Optional[str] = None      # mentee id
    assigned_by: Optional[str] = None      # mentor/admin id
    assigned_by_name: Optional[str] = None


class AssignTaskRequest(BaseModel):
    mentee_id: str
    title: str
    description: str
    category: str = "General"
    estimated_time: str = "30 min"


TaskStatus = Literal["pending", "in-progress", "done"]


class UpdateTaskStatusRequest(BaseModel):
    status: TaskStatus


class AddCommentRequest(BaseModel):
    body: str = Field(..., max_length=2000)
    mentions: List[str] = []  # user ids picked from the task's people list


class GenerateForMenteeRequest(BaseModel):
    mentee_id: str
    prompt: Optional[str] = None  # optional extra guidance / role focus


class AddEmployeeRequest(BaseModel):
    name: str
    email: str
    role: str = "New Hire"  # job title
    team: Optional[str] = None
    mentor_id: str


class UpdateEmployeeRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=3, max_length=120)
    role: str = Field(default="New Hire", max_length=60)  # job title
    team: Optional[str] = Field(default=None, max_length=60)
    mentor_id: str


# ─── Plan builder ─────────────────────────────────────────────────────────────
class PlanResponse(BaseModel):
    tasks: List[Task] = Field(default_factory=list)
    message: str = ""


# ─── Escalated questions (mentor human-in-the-loop) ───────────────────────────
class EscalatedQuestion(BaseModel):
    id: str
    question: str
    mentee_id: Optional[str] = None
    mentee_name: Optional[str] = None
    mentor_id: Optional[str] = None
    reason: str = ""
    status: str = "open"  # open | answered | dismissed
    answer: Optional[str] = None
    gap_id: Optional[str] = None
    created_at: str
    # Set when the mentor closes it as not relevant.
    dismiss_reason: Optional[str] = None
    dismiss_note: Optional[str] = None
    closed_by_name: Optional[str] = None
    closed_at: Optional[str] = None


DismissReason = Literal["not_work", "not_serious", "already_answered", "ask_elsewhere"]
DISMISS_LABELS = {
    "not_work": "Not about work at Northwind",
    "not_serious": "Not a serious question",
    "already_answered": "Already answered",
    "ask_elsewhere": "Needs a different contact",
}


class DismissQuestionRequest(BaseModel):
    reason: DismissReason
    note: str = Field(..., max_length=500)


class AnswerQuestionRequest(BaseModel):
    answer: str


# ─── Knowledge-base gaps ──────────────────────────────────────────────────────
class Gap(BaseModel):
    id: str
    question: str
    asked_by: Optional[str] = None
    role: Optional[str] = None
    reason: str = ""
    status: str = "open"  # open | routed | resolved | dismissed
    created_at: str


# ─── Documents ────────────────────────────────────────────────────────────────
class DocumentMeta(BaseModel):
    id: str
    title: str
    chunks: int
    source: str = "seed"  # seed | upload
