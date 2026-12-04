"""API routes: chat over SSE, conversation history, effective documents, escalation tickets,
traces and health."""

from __future__ import annotations

import math
from collections.abc import AsyncIterable
from datetime import date
from typing import Annotated

import redis
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from fastapi.sse import EventSourceResponse, ServerSentEvent
from pydantic import BaseModel

from app.agent.escalation import EscalationStore
from app.agent.loop import LinaAgent
from app.agent.memory import SESSION_ID, ConversationMemory
from app.agent.schemas import LinaAnswer
from app.api.owner import owner_key
from app.api.rate_limit import RateLimiter
from app.api.schemas import (
    AgentStatus,
    ChatRequest,
    DocumentItemResponse,
    DocumentsResponse,
    DocumentVersionResponse,
    EscalationsResponse,
    HealthResponse,
    ItemHeading,
    SessionMessage,
    SessionMessagesResponse,
    SessionsResponse,
)
from app.api.sse import chat_events
from app.config import Settings
from app.observability.tracing import TraceEvent, TraceStore
from app.retrieval.catalog import DocumentCatalog

router = APIRouter()

TraceId = Annotated[str, Path(pattern=r"^[0-9a-f]{12}$", description="trace_id (12 hex)")]
DocId = Annotated[str, Path(pattern=r"^[a-z0-9_-]{1,40}$", description="doc_id, ex.: regulamento")]
VersionNumber = Annotated[str, Path(pattern=r"^\d+\.\d+$", description="versão, ex.: 2.0")]
SessionIdPath = Annotated[str, Path(pattern=SESSION_ID.pattern, description="session_id da conversa")]
Owner = Annotated[str, Depends(owner_key)]
ItemNumber = Annotated[str, Path(pattern=r"^\d+\.\d+$", description="item no formato N.N, ex.: 5.2")]

HISTORY_UNAVAILABLE = "O histórico de conversas está indisponível agora. Tente de novo em instantes."
NOT_FOUND = "Conversa não encontrada."

UNAVAILABLE = {
    "no_api_key": "A Lina não está disponível: configure ANTHROPIC_API_KEY em backend/.env.",
    "not_loaded": "A Lina ainda não foi carregada neste servidor.",
}


class TraceResponse(BaseModel):
    trace_id: str
    events: list[TraceEvent]


# --- app state ------------------------------------------------------------------------------


def _settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def _agent(request: Request) -> LinaAgent | None:
    agent: LinaAgent | None = request.app.state.agent
    return agent


def _agent_status(request: Request) -> AgentStatus:
    status: AgentStatus = request.app.state.agent_status
    return status


def _trace_store(request: Request) -> TraceStore | None:
    store: TraceStore | None = request.app.state.trace_store
    return store


def _memory(request: Request) -> ConversationMemory:
    """The agent's conversation store (Redis); without an agent, one built from settings."""
    agent = _agent(request)
    if agent is not None:
        return agent.memory
    memory: ConversationMemory | None = request.app.state.memory
    if memory is None:
        memory = ConversationMemory.from_settings(_settings(request))
        request.app.state.memory = memory
    return memory


def ready_catalog(request: Request) -> DocumentCatalog:
    """The document catalog, which does not depend on the agent or on the API key."""
    catalog: DocumentCatalog | None = request.app.state.catalog
    if catalog is None:
        agent = _agent(request)
        if agent is not None and agent.index is not None:
            catalog = agent.index.catalog
    if catalog is None:
        raise HTTPException(status_code=503, detail="A base de documentos está indisponível.")
    return catalog


def ready_agent(request: Request) -> LinaAgent:
    """The agent, or 503 before anything streams. A degraded agent (index down) still answers:
    it abstains with a ticket, as the fail-closed design asks."""
    agent = _agent(request)
    if agent is None:
        status = _agent_status(request)
        raise HTTPException(status_code=503, detail=UNAVAILABLE.get(status, UNAVAILABLE["not_loaded"]))
    return agent


def chat_request(body: ChatRequest, request: Request, owner: Owner) -> ChatRequest:
    """Validation that must answer with an HTTP error, before the event stream starts. A
    session_id is claimed for the caller on first use; someone else's conversation is a 404
    (its existence is not revealed) and never reaches the model as history."""
    settings = _settings(request)
    if len(body.question) > settings.api_max_question_chars:
        raise HTTPException(
            status_code=413,
            detail=f"Pergunta acima de {settings.api_max_question_chars} caracteres.",
        )
    ready_agent(request)
    limiter: RateLimiter = request.app.state.rate_limiter
    key = f"session:{body.session_id}" if body.session_id else f"owner:{owner}"
    wait = limiter.check(key)
    if wait is not None:
        raise HTTPException(
            status_code=429,
            detail="Muitas perguntas em pouco tempo. Aguarde um instante e tente de novo.",
            headers={"Retry-After": str(max(1, math.ceil(wait)))},
        )
    if body.session_id:
        try:
            mine = _memory(request).claim(body.session_id, owner)
        except redis.RedisError:
            # Ownership cannot be checked: never answer inside a conversation blindly.
            raise HTTPException(status_code=503, detail=HISTORY_UNAVAILABLE) from None
        if not mine:
            raise HTTPException(status_code=404, detail=NOT_FOUND)
    return body


# --- routes ---------------------------------------------------------------------------------


@router.get("/health")
def health(request: Request) -> HealthResponse:
    agent = _agent(request)
    return HealthResponse(
        status="ok",
        tracing=_trace_store(request) is not None,
        agent=_agent_status(request),
        history="ok" if _memory(request).ping() else "unavailable",
        corpus_version=agent.corpus_version if agent else None,
    )


@router.post("/api/chat", response_class=EventSourceResponse)
async def chat(
    request: Request, body: Annotated[ChatRequest, Depends(chat_request)]
) -> AsyncIterable[ServerSentEvent]:
    """Stream: status → passages → delta (draft) → final (after the output guard) | error."""
    async for event in chat_events(ready_agent(request), body):
        yield event


@router.get("/api/documents")
def documents(
    request: Request,
    reference_date: Annotated[date, Query(description="Data de referência (AAAA-MM-DD).")],
    include_history: Annotated[
        bool, Query(description="Também as versões anteriores e futuras, cada uma com o status.")
    ] = False,
) -> DocumentsResponse:
    """Documents and versions in force on the date (all versions with `include_history`), with
    status, neighbouring versions and item titles. Works without the agent."""
    catalog = ready_catalog(request)
    return DocumentsResponse(
        reference_date=reference_date,
        corpus_version=catalog.corpus_version,
        documents=catalog.list_documents(reference_date, include_history),
    )


@router.get("/api/documents/{doc_id}/versions/{version}")
def document_version(
    request: Request,
    doc_id: DocId,
    version: VersionNumber,
    reference_date: Annotated[date, Query(description="Data de referência (AAAA-MM-DD).")],
) -> DocumentVersionResponse:
    """One document version in full, with its status on the date (for the reading screen)."""
    catalog = ready_catalog(request)
    found = catalog.get_version(doc_id, version, reference_date)
    if found is None:
        raise HTTPException(
            status_code=404, detail=f"Documento {doc_id} v{version} não encontrado."
        )
    return DocumentVersionResponse(
        reference_date=reference_date, corpus_version=catalog.corpus_version, **found.model_dump()
    )


@router.get("/api/documents/{doc_id}/items/{item}")
def document_item(
    request: Request,
    doc_id: DocId,
    item: ItemNumber,
    reference_date: Annotated[date, Query(description="Data de referência (AAAA-MM-DD).")],
    version: Annotated[
        str | None,
        Query(pattern=r"^\d+\.\d+$", description="Versão exata (ex.: a da citação); "
              "sem ela, a versão vigente na data."),
    ] = None,
) -> DocumentItemResponse:
    """Full text of one item, for the side panel opened from a citation. With `version` it
    returns exactly that version (its `status` on the date says whether it is in force);
    without it, the version in force on `reference_date`."""
    agent = ready_agent(request)
    index = agent.index
    if index is None:
        raise HTTPException(status_code=503, detail="A base de documentos está indisponível.")
    passage = (
        index.get_item_version(doc_id, version, item, reference_date) if version
        else index.get_item(doc_id, item, reference_date)
    )
    if passage is None:
        detail = (
            f"Item {item} não encontrado em {doc_id} v{version}." if version
            else f"Item {item} de {doc_id} não tem versão vigente em {reference_date.isoformat()}."
        )
        raise HTTPException(status_code=404, detail=detail)
    document = index.get_document(passage.doc_id, passage.version)
    return DocumentItemResponse(
        reference_date=reference_date,
        chunk_id=passage.chunk_id,
        doc_id=passage.doc_id,
        doc_title=passage.doc_title,
        version=passage.version,
        item=passage.item,
        title=passage.title,
        text=passage.text,
        status=passage.status,
        is_effective=passage.is_effective,
        effective_from=passage.effective_from,
        effective_until=passage.effective_until,
        superseded_by=passage.superseded_by,
        document_items=[
            ItemHeading(item=entry.number, title=entry.title)
            for entry in (document.items if document else [])
        ],
    )


@router.get("/api/escalations")
def escalations(
    request: Request, limit: Annotated[int, Query(ge=1, le=500)] = 50
) -> EscalationsResponse:
    """Human escalation tickets, newest first (the question is kept as written, for follow-up)."""
    agent = _agent(request)
    store = (
        agent.escalations if agent
        else EscalationStore(_settings(request).data_dir / "lina.sqlite3")
    )
    return EscalationsResponse(tickets=store.list(limit))


@router.get("/api/traces/{trace_id}")
def get_trace(trace_id: TraceId, request: Request) -> TraceResponse:
    """Every recorded event of one question, in order (personal data already masked)."""
    store = _trace_store(request)
    if store is None:
        raise HTTPException(status_code=404, detail="tracing desativado")
    events = store.find(trace_id)
    if not events:
        raise HTTPException(status_code=404, detail="trace não encontrado")
    return TraceResponse(trace_id=trace_id, events=events)


# --- conversation history (sidebar) ---------------------------------------------------------


def _owned(memory: ConversationMemory, session_id: str, owner: str) -> None:
    if memory.owner_of(session_id) != owner:
        raise HTTPException(status_code=404, detail=NOT_FOUND)


@router.get("/api/sessions")
def sessions(
    request: Request, response: Response, owner: Owner, limit: Annotated[int, Query(ge=1, le=200)] = 50
) -> SessionsResponse:
    """The caller's conversations (owner cookie), most recent activity first."""
    response.headers["Cache-Control"] = "private, no-store"
    try:
        return SessionsResponse(sessions=_memory(request).sessions(owner, limit))
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=HISTORY_UNAVAILABLE) from None


@router.get("/api/sessions/{session_id}/messages")
def session_messages(
    request: Request, response: Response, session_id: SessionIdPath, owner: Owner
) -> SessionMessagesResponse:
    """Every question and answer of one of the caller's conversations, oldest first."""
    response.headers["Cache-Control"] = "private, no-store"
    memory = _memory(request)
    try:
        _owned(memory, session_id, owner)
        summary = memory.summary(session_id)
        turns = memory.messages(session_id)
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=HISTORY_UNAVAILABLE) from None
    if summary is None:  # claimed but no turn yet, or expired between the two reads
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    messages = []
    for turn in turns:
        payload = turn.payload or {}
        stored = payload.get("answer")
        messages.append(SessionMessage(
            created_at=turn.created_at,
            reference_date=turn.reference_date,
            question=turn.question,
            action=turn.action,
            answer_text=turn.answer,
            answer=LinaAnswer.model_validate(stored) if stored else None,
            trace_id=payload.get("trace_id"),
            cache_hit=bool(payload.get("cache_hit", False)),
        ))
    return SessionMessagesResponse(
        session_id=session_id, title=summary.title, expires_at=summary.expires_at,
        messages=messages,
    )


@router.delete("/api/sessions/{session_id}", status_code=204)
def delete_session(request: Request, session_id: SessionIdPath, owner: Owner) -> Response:
    """Delete one of the caller's conversations (history and model memory)."""
    memory = _memory(request)
    try:
        _owned(memory, session_id, owner)
        memory.clear(session_id)
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=HISTORY_UNAVAILABLE) from None
    return Response(status_code=204)
