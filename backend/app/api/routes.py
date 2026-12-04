"""API routes: chat over SSE, effective documents, escalation tickets, traces and health."""

from __future__ import annotations

import math
from collections.abc import AsyncIterable
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request
from fastapi.sse import EventSourceResponse, ServerSentEvent
from pydantic import BaseModel

from app.agent.escalation import EscalationStore
from app.agent.loop import LinaAgent
from app.api.rate_limit import RateLimiter
from app.api.schemas import (
    AgentStatus,
    ChatRequest,
    DocumentsResponse,
    EscalationsResponse,
    HealthResponse,
)
from app.api.sse import chat_events
from app.config import Settings
from app.observability.tracing import TraceEvent, TraceStore

router = APIRouter()

TraceId = Annotated[str, Path(pattern=r"^[0-9a-f]{12}$", description="trace_id (12 hex)")]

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


def ready_agent(request: Request) -> LinaAgent:
    """The agent, or 503 before anything streams. A degraded agent (index down) still answers:
    it abstains with a ticket, as the fail-closed design asks."""
    agent = _agent(request)
    if agent is None:
        status = _agent_status(request)
        raise HTTPException(status_code=503, detail=UNAVAILABLE.get(status, UNAVAILABLE["not_loaded"]))
    return agent


def chat_request(body: ChatRequest, request: Request) -> ChatRequest:
    """Validation that must answer with an HTTP error, before the event stream starts."""
    settings = _settings(request)
    if len(body.question) > settings.api_max_question_chars:
        raise HTTPException(
            status_code=413,
            detail=f"Pergunta acima de {settings.api_max_question_chars} caracteres.",
        )
    ready_agent(request)
    limiter: RateLimiter = request.app.state.rate_limiter
    client = request.client.host if request.client else "unknown"
    key = f"session:{body.session_id}" if body.session_id else f"client:{client}"
    wait = limiter.check(key)
    if wait is not None:
        raise HTTPException(
            status_code=429,
            detail="Muitas perguntas em pouco tempo. Aguarde um instante e tente de novo.",
            headers={"Retry-After": str(max(1, math.ceil(wait)))},
        )
    return body


# --- routes ---------------------------------------------------------------------------------


@router.get("/health")
def health(request: Request) -> HealthResponse:
    agent = _agent(request)
    return HealthResponse(
        status="ok",
        tracing=_trace_store(request) is not None,
        agent=_agent_status(request),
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
) -> DocumentsResponse:
    """Documents and versions in force on the date, with their item numbers."""
    agent = ready_agent(request)
    if agent.index is None:
        raise HTTPException(status_code=503, detail="A base de documentos está indisponível.")
    return DocumentsResponse(
        reference_date=reference_date,
        corpus_version=agent.index.corpus_version,
        documents=agent.index.list_effective_documents(reference_date),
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
