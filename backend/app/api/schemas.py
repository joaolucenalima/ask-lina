"""Request and response models of the HTTP API (phase 9)."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.agent.escalation import Ticket
from app.agent.memory import SESSION_ID, SessionSummary
from app.agent.schemas import LinaAnswer
from app.retrieval.catalog import DocumentSummary, DocumentVersion

AgentStatus = Literal["ready", "degraded", "no_api_key", "not_loaded"]
HistoryStatus = Literal["ok", "unavailable"]


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_id: str | None = Field(
        default=None, pattern=SESSION_ID.pattern,
        description="Conversa (1–64 caracteres A-Z a-z 0-9 _ -); sem ela, não há memória.",
    )
    question: str = Field(min_length=1, description="Pergunta em português.")
    reference_date: date = Field(description="Data em que a regra precisa estar vigente.")


class ChatFinal(BaseModel):
    """Payload of the `final` SSE event: the answer after the output guard."""

    trace_id: str
    answer: LinaAnswer
    cache_hit: bool
    latency_ms: int


class HealthResponse(BaseModel):
    status: str
    tracing: bool
    agent: AgentStatus
    history: HistoryStatus
    corpus_version: str | None
    local_traces: bool = False


class DocumentsResponse(BaseModel):
    reference_date: date
    corpus_version: str
    documents: list[DocumentSummary]


class DocumentVersionResponse(DocumentVersion):
    """One document version with every item in full."""

    reference_date: date
    corpus_version: str


class ItemHeading(BaseModel):
    item: str
    title: str


class DocumentItemResponse(BaseModel):
    """One item of one document version, to show next to a citation."""

    reference_date: date
    chunk_id: str
    doc_id: str
    doc_title: str
    version: str
    item: str
    title: str
    text: str
    status: Literal["effective", "superseded", "future"]
    is_effective: bool
    effective_from: date
    effective_until: date | None
    superseded_by: str | None
    # Every item of the same document version, in order, so the panel can show the context.
    document_items: list[ItemHeading]


class EscalationsResponse(BaseModel):
    tickets: list[Ticket]


class SessionsResponse(BaseModel):
    """The caller's conversations (sidebar), most recent activity first."""

    sessions: list[SessionSummary]


class SessionMessage(BaseModel):
    created_at: datetime
    reference_date: date
    question: str
    action: str | None
    answer_text: str
    # Full answer as delivered (citations, limitations, ticket); None for turns stored without it.
    answer: LinaAnswer | None
    trace_id: str | None
    cache_hit: bool


class SessionMessagesResponse(BaseModel):
    session_id: str
    title: str
    expires_at: datetime | None  # the conversation disappears then, unless a new message comes
    messages: list[SessionMessage]
    handoff_ticket_id: str | None = None


class TraceListItem(BaseModel):
    """One question of the caller's conversations, as a row of the traces table."""

    trace_id: str
    question: str
    # None for traces with no conversation (CLI, evals, API without a session).
    session_id: str | None
    session_title: str
    # chat = a turn of one of the caller's conversations; the rest come from `trace.start`.
    origin: Literal["chat", "api", "cli", "eval"]
    action: str
    escalation_category: str | None
    reference_date: date
    created_at: datetime
    cache_hit: bool
    # From the trace file (answer.final); None when the trace was pruned or tracing is off.
    latency_ms: int | None
    tokens_total: int | None
    tokens_cached: int | None


class TraceListResponse(BaseModel):
    total: int  # rows matching the filters, before pagination
    local_traces: bool = False  # the server also lists traces with no owner (dev flag)
    limit: int
    offset: int
    traces: list[TraceListItem]
