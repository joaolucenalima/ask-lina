"""API routes: chat over SSE, conversation history, effective documents, escalation tickets,
traces and health."""

from __future__ import annotations

import math
from collections.abc import AsyncIterable, Callable
from datetime import UTC, date, datetime
from functools import partial
from threading import Lock
from typing import Annotated, Any, Literal

import redis
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from fastapi.sse import EventSourceResponse, ServerSentEvent
from pydantic import BaseModel

from app.agent.escalation import EscalationStore
from app.agent.loop import LinaAgent
from app.agent.memory import SESSION_ID, ConversationMemory
from app.agent.progress import ProgressListener
from app.agent.schemas import AgentResult, LinaAnswer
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
    TraceListItem,
    TraceListResponse,
)
from app.api.sse import chat_events
from app.config import Settings
from app.observability.tracing import TraceDigest, TraceEvent, TraceStore
from app.retrieval.catalog import DocumentCatalog
from app.timeutil import as_utc

router = APIRouter()

TraceId = Annotated[str, Path(pattern=r"^[0-9a-f]{12}$", description="trace_id (12 hex)")]
DocId = Annotated[str, Path(pattern=r"^[a-z0-9_-]{1,40}$", description="doc_id, ex.: regulamento")]
VersionNumber = Annotated[str, Path(pattern=r"^\d+\.\d+$", description="versão, ex.: 2.0")]
SessionIdPath = Annotated[str, Path(pattern=SESSION_ID.pattern, description="session_id da conversa")]
Owner = Annotated[str, Depends(owner_key)]
ItemNumber = Annotated[str, Path(pattern=r"^\d+\.\d+$", description="item no formato N.N, ex.: 5.2")]

HISTORY_UNAVAILABLE = "O histórico de conversas está indisponível agora. Tente de novo em instantes."
NOT_FOUND = "Conversa não encontrada."
TRACE_SCAN_LIMIT = 2000  # newest traces read from the JSONL files when local traces are on
SESSIONS_SCANNED = 200  # conversations read per listing (the sidebar caps at 200 too)

AGENT_UNAVAILABLE = "A Lina está indisponível no momento. Tente novamente mais tarde."

# The deployed API uses one worker. Shared stripes keep lock storage bounded.
_CHAT_LOCKS = tuple(Lock() for _ in range(256))


def _chat_lock(session_id: str):
    return _CHAT_LOCKS[hash(session_id) % len(_CHAT_LOCKS)]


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
        raise HTTPException(status_code=503, detail=AGENT_UNAVAILABLE)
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
    if not body.session_id:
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
        if _agent(request) is None:
            try:
                if not _handoff(request, body.session_id, owner)[1]:
                    ready_agent(request)
            except redis.RedisError:
                raise HTTPException(status_code=503, detail=HISTORY_UNAVAILABLE) from None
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
        local_traces=_settings(request).api_local_traces,
    )


def _tickets(request: Request) -> EscalationStore:
    agent = _agent(request)
    return (
        agent.escalations if agent
        else EscalationStore(_settings(request).data_dir / "lina.sqlite3")
    )


def _handoff(
    request: Request, session_id: str, owner: str,
) -> tuple[str, str | None]:
    memory = _memory(request)
    conversation_id = memory.conversation_id(session_id, owner)
    if conversation_id is None:
        raise HTTPException(status_code=404, detail=NOT_FOUND)

    store = _tickets(request)
    ticket_id = store.handoff(conversation_id)
    if ticket_id:
        return conversation_id, ticket_id

    for turn in memory.messages(session_id):
        if turn.action != "abstain_and_escalate":
            continue
        ticket_id = ((turn.payload or {}).get("answer") or {}).get("ticket_id")
        if ticket_id:
            store.link(conversation_id, ticket_id)
            return conversation_id, ticket_id
    return conversation_id, None


def _run_chat(
    request: Request, owner: str, body: ChatRequest, listener: ProgressListener,
) -> AgentResult | str:
    if not body.session_id:
        return ready_agent(request).answer(body.question, body.reference_date, listener=listener)

    session_id = body.session_id
    with _chat_lock(session_id):
        memory = _memory(request)
        conversation_id, ticket_id = _handoff(request, session_id, owner)
        if ticket_id:
            memory.append(session_id, body.reference_date, body.question, "", None, flagged=False)
            return ticket_id

        return ready_agent(request).answer(
            body.question, body.reference_date, session_id, listener=listener,
            conversation_id=conversation_id,
        )


@router.post("/api/chat", response_class=EventSourceResponse)
async def chat(
    request: Request, body: Annotated[ChatRequest, Depends(chat_request)], owner: Owner,
) -> AsyncIterable[ServerSentEvent]:
    async for event in chat_events(body, partial(_run_chat, request, owner)):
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
    return EscalationsResponse(tickets=_tickets(request).list(limit))


def _owner_turns(
    memory: ConversationMemory, owner: str, session_id: str | None = None
) -> list[tuple[datetime, int, Any, Any]]:
    """(created_at, position, summary, turn) of every turn with a trace in the owner's own
    conversations. Raises redis.RedisError; the source of "whose trace is it"."""
    rows: list[tuple[datetime, int, Any, Any]] = []
    for summary in memory.sessions(owner, SESSIONS_SCANNED):
        if session_id and summary.session_id != session_id:
            continue
        for position, turn in enumerate(memory.messages(summary.session_id)):
            if (turn.payload or {}).get("trace_id"):
                rows.append((turn.created_at, position, summary, turn))
    return rows


def _no_owner(memory: ConversationMemory, owner: str, origin: str, session_id: str | None) -> bool:
    """A trace that nobody's conversation holds: a CLI/eval run, or an API call with no
    session. A trace of a session claimed by another owner is never one of these."""
    if session_id:
        holder = memory.owner_of(session_id)
        if holder is not None and holder != owner:
            return False
    return origin != "api" or not session_id


def _local_origin(origin: str) -> Literal["api", "cli", "eval"]:
    return "cli" if origin == "cli" else "eval" if origin == "eval" else "api"


@router.get("/api/traces")
def list_traces(
    request: Request,
    response: Response,
    owner: Owner,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
    action: Annotated[
        Literal["answer", "abstain_and_escalate", "keep_sources"] | None,
        Query(description="Só um desfecho."),
    ] = None,
    session_id: Annotated[
        str | None, Query(pattern=SESSION_ID.pattern, description="Só uma conversa.")
    ] = None,
    q: Annotated[
        str | None, Query(max_length=200, description="Trecho da pergunta ou do trace_id.")
    ] = None,
    since: Annotated[
        datetime | None,
        Query(description="A partir deste instante (inclusive; sem fuso, vale UTC)."),
    ] = None,
    until: Annotated[
        datetime | None,
        Query(description="Até este instante (inclusive; sem fuso, vale UTC)."),
    ] = None,
    origin: Annotated[
        Literal["chat", "api", "cli", "eval"] | None, Query(description="Só uma origem.")
    ] = None,
) -> TraceListResponse:
    """Questions of the caller's own conversations (owner cookie), newest first. The trace
    files have no owner, so the list is built from the conversations in Redis, never from the
    trace directory. With `LINA_API_LOCAL_TRACES` (dev) it also lists the traces that belong
    to nobody (CLI, evals, API without a session), read from the newest `TRACE_SCAN_LIMIT`
    traces of the daily files, never those of another owner's conversation."""
    response.headers["Cache-Control"] = "private, no-store"
    memory = _memory(request)
    store = _trace_store(request)
    local = _settings(request).api_local_traces
    needle = q.strip().lower() if q else ""
    # The browser sends its own midnight as an instant: the period follows the user's zone.
    start = _utc_instant(since)
    end = _utc_instant(until)

    def keep(when: datetime, question: str, trace_id: str, kind: str, act: str | None) -> bool:
        return (
            (not action or act == action)
            and (not origin or kind == origin)
            and (not start or when >= start)
            and (not end or when <= end)
            and (not needle or needle in question.lower() or needle in trace_id)
        )

    # (created_at, position, builder): items are only built, and enriched, for the page.
    rows: list[tuple[datetime, int, Callable[[], TraceListItem]]] = []
    try:
        owned = _owner_turns(memory, owner, session_id)
        owned_ids = {row[3].payload["trace_id"] for row in owned}
        for created_at, position, summary, turn in owned:
            trace_id = turn.payload["trace_id"]
            if keep(created_at, turn.question, trace_id, "chat", turn.action):
                rows.append((created_at, position, partial(
                    _owner_item, store, summary, turn, created_at
                )))
        if local and store is not None:
            for digest in store.scan(TRACE_SCAN_LIMIT):
                if digest.trace_id in owned_ids or digest.action is None:
                    continue
                if session_id and digest.session_id != session_id:
                    continue
                if not _no_owner(memory, owner, digest.origin, digest.session_id):
                    continue
                kind = _local_origin(digest.origin)
                when = as_utc(digest.ts)
                if keep(when, digest.question, digest.trace_id, kind, digest.action):
                    rows.append((when, 0, partial(_local_item, digest, kind, when)))
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=HISTORY_UNAVAILABLE) from None
    # created_at has 1 s resolution: the turn's position keeps a conversation's turns in order.
    rows.sort(key=lambda row: (row[0], row[1]), reverse=True)
    items = [build() for _, _, build in rows[offset : offset + limit]]
    return TraceListResponse(total=len(rows), limit=limit, offset=offset, traces=items,
                             local_traces=local)


def _utc_instant(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _owner_item(
    store: TraceStore | None, summary: Any, turn: Any, created_at: datetime
) -> TraceListItem:
    payload = turn.payload
    stored = payload.get("answer") or {}
    final_data = _final_data(store, payload["trace_id"])
    usage = final_data.get("usage") if final_data else None
    return TraceListItem(
        trace_id=payload["trace_id"], question=turn.question,
        session_id=summary.session_id, session_title=summary.title, origin="chat",
        action=turn.action, escalation_category=stored.get("escalation_category"),
        reference_date=turn.reference_date, created_at=created_at,
        cache_hit=bool(payload.get("cache_hit", False)),
        latency_ms=final_data.get("latency_ms") if final_data else None,
        tokens_total=sum(usage.values()) if usage else None,
        tokens_cached=usage.get("cache_read_input_tokens", 0) if usage else None,
    )


def _local_item(digest: TraceDigest, kind: str, when: datetime) -> TraceListItem:
    return TraceListItem(
        trace_id=digest.trace_id, question=digest.question, session_id=digest.session_id,
        session_title="", origin=kind,  # type: ignore[arg-type]
        action=digest.action or "", escalation_category=digest.escalation_category,
        reference_date=date.fromisoformat(digest.reference_date) if digest.reference_date
        else when.date(),
        created_at=when, cache_hit=digest.cache_hit, latency_ms=digest.latency_ms,
        tokens_total=digest.tokens_total, tokens_cached=digest.tokens_cached,
    )


def _final_data(store: TraceStore | None, trace_id: str) -> dict[str, Any] | None:
    """`answer.final` of a trace (latency and usage), or None if the trace is gone."""
    if store is None:
        return None
    for event in store.find(trace_id):
        if event.event == "answer.final":
            return event.data
    return None


@router.get("/api/traces/{trace_id}")
def get_trace(
    trace_id: TraceId, request: Request, response: Response, owner: Owner
) -> TraceResponse:
    """Every recorded event of one question, in order (personal data already masked). Only
    for the owner of the conversation that holds the question: anyone else gets the same 404
    as for a trace that does not exist. With `LINA_API_LOCAL_TRACES` (dev) a trace that
    belongs to nobody also opens."""
    response.headers["Cache-Control"] = "private, no-store"
    memory = _memory(request)
    store = _trace_store(request)
    events: list[TraceEvent] = []
    try:
        if any(
            row[3].payload["trace_id"] == trace_id for row in _owner_turns(memory, owner)
        ):
            events = store.find(trace_id) if store is not None else []
        elif _settings(request).api_local_traces and store is not None:
            found = store.find(trace_id)
            start = next((e for e in found if e.event == "trace.start"), None)
            if start is not None and _no_owner(
                memory, owner, str(start.data.get("origin") or ""), start.data.get("session_id")
            ):
                events = found
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=HISTORY_UNAVAILABLE) from None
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
        handoff = _handoff(request, session_id, owner) if summary else None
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
        messages=messages, handoff_ticket_id=handoff[1] if handoff else None,
    )


@router.delete("/api/sessions/{session_id}", status_code=204)
def delete_session(request: Request, session_id: SessionIdPath, owner: Owner) -> Response:
    """Delete one of the caller's conversations (history and model memory)."""
    memory = _memory(request)
    try:
        with _chat_lock(session_id):
            _owned(memory, session_id, owner)
            memory.clear(session_id)
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=HISTORY_UNAVAILABLE) from None
    return Response(status_code=204)
