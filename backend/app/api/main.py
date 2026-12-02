"""FastAPI application. Run from backend/: uv run uvicorn app.api.main:app --reload"""

from __future__ import annotations

from fastapi import FastAPI

from app.api.routes import router
from app.config import Settings, get_settings
from app.observability.tracing import TraceStore


def create_app(settings: Settings | None = None, trace_store: TraceStore | None = None) -> FastAPI:
    settings = settings or get_settings()
    app = FastAPI(title="Lina (FICTÍCIO)", version="0.7.0")
    app.state.trace_store = trace_store or (
        TraceStore(settings.resolved_trace_dir, settings.trace_retention_days)
        if settings.trace_enabled else None
    )
    app.include_router(router)
    return app


app = create_app()
