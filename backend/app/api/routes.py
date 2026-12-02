"""API routes. Phase 7: health and trace lookup (phase 9 adds chat, documents, escalations)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Request
from pydantic import BaseModel

from app.observability.tracing import TraceEvent, TraceStore

router = APIRouter()

TraceId = Annotated[str, Path(pattern=r"^[0-9a-f]{12}$", description="trace_id (12 hex)")]


class HealthResponse(BaseModel):
    status: str
    tracing: bool


class TraceResponse(BaseModel):
    trace_id: str
    events: list[TraceEvent]


def _trace_store(request: Request) -> TraceStore | None:
    store: TraceStore | None = request.app.state.trace_store
    return store


@router.get("/health")
def health(request: Request) -> HealthResponse:
    return HealthResponse(status="ok", tracing=_trace_store(request) is not None)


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
