"""FastAPI application (phase 9). Run from backend/:
    uv run uvicorn app.api.main:app --reload

At startup the server loads the document catalog (no key needed), then builds the index (local
embeddings) and the agent. Without ANTHROPIC_API_KEY the API still starts (health, documents,
traces, tickets) and /api/chat answers 503; if the index fails, the agent runs in degraded mode
and every question becomes an abstention.
"""

from __future__ import annotations

import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import anyio
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agent.loop import LinaAgent
from app.api.owner import OwnerCookieMiddleware
from app.api.rate_limit import RateLimiter
from app.api.routes import router
from app.api.schemas import AgentStatus
from app.config import Settings, get_settings
from app.observability.tracing import TraceStore
from app.retrieval.catalog import DocumentCatalog
from app.retrieval.index import build_index

logger = logging.getLogger(__name__)


def build_agent(
    settings: Settings, traces: TraceStore | None
) -> tuple[LinaAgent | None, AgentStatus]:
    if settings.anthropic_api_key is None and not os.environ.get("ANTHROPIC_API_KEY"):
        logger.warning("ANTHROPIC_API_KEY not set: /api/chat will answer 503")
        return None, "no_api_key"
    index_error = None
    try:
        index = build_index(settings.corpus_dir, settings=settings)
    except Exception as error:  # noqa: BLE001 - any index failure → degraded mode (abstain)
        index = None
        index_error = f"{type(error).__name__}: {error}"
        logger.error("index unavailable, degraded mode: %s", index_error)
    agent = LinaAgent(
        index, settings=settings, index_error=index_error, traces=traces, origin="api"
    )
    return agent, "ready" if index is not None else "degraded"


def build_catalog(settings: Settings) -> DocumentCatalog | None:
    """Loads the documents only (no embeddings): the Documentos screens need no API key."""
    try:
        return DocumentCatalog.from_dir(settings.corpus_dir)
    except Exception as error:  # noqa: BLE001 - the endpoints answer 503 instead
        logger.error("document catalog unavailable: %s: %s", type(error).__name__, error)
        return None


def create_app(
    settings: Settings | None = None,
    trace_store: TraceStore | None = None,
    agent: LinaAgent | None = None,
) -> FastAPI:
    """`agent` is injected by tests; otherwise it is built at startup (`api_load_agent`)."""
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if app.state.catalog is None and settings.api_load_agent:
            app.state.catalog = await anyio.to_thread.run_sync(build_catalog, settings)
        if app.state.agent is None and settings.api_load_agent:
            built, status = await anyio.to_thread.run_sync(
                build_agent, settings, app.state.trace_store
            )
            app.state.agent, app.state.agent_status = built, status
        yield
        if app.state.agent is not None:
            app.state.agent.telemetry.force_flush()

    app = FastAPI(title="Lina (FICTÍCIO)", version="0.9.0", lifespan=lifespan)
    app.state.settings = settings
    app.state.trace_store = trace_store or (
        agent.traces if agent is not None
        else TraceStore(settings.resolved_trace_dir, settings.trace_retention_days)
        if settings.trace_enabled else None
    )
    app.state.agent = agent
    app.state.memory = agent.memory if agent is not None else None  # Redis, built lazily
    app.state.catalog = agent.index.catalog if agent is not None and agent.index else None
    app.state.agent_status = (
        "not_loaded" if agent is None else "ready" if agent.index is not None else "degraded"
    )
    app.state.rate_limiter = RateLimiter(
        settings.api_rate_limit_requests, settings.api_rate_limit_window_seconds
    )
    # Order matters: the last one added runs first. CORS answers preflights before the owner
    # cookie is created; credentials are allowed because the origins are explicit, never "*".
    app.add_middleware(OwnerCookieMiddleware, secure=settings.api_owner_cookie_secure)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.api_cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Content-Type"],
    )
    app.include_router(router)
    return app


app = create_app()
