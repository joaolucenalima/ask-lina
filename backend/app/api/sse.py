"""Server-Sent Events for POST /api/chat (phase 9).

The agent is synchronous (SDK streaming, SQLite): it runs in a worker thread and its progress
listener hands events to the event loop through an asyncio queue. Event order:

    status   {stage, message, trace_id?, tool?}  e.g. "Buscando no regulamento…"
    passages {passages: [{chunk_id, doc_id, doc_title, version, item, title, status, ...}]}
    delta    {text, attempt}   draft of the `answer` field; a new `attempt` replaces the draft
    final    {trace_id, answer: LinaAnswer, cache_hit, latency_ms}   already through the guard
    message_saved {ticket_id}   user message persisted after handoff
    error    {message}         unexpected failure; no final follows

If the client disconnects, the question still runs to the end in its thread, so the trace and
any ticket are written anyway.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator, Callable
from typing import Any

import redis
from fastapi import HTTPException
from fastapi.sse import ServerSentEvent

from app.agent.progress import ProgressListener
from app.agent.schemas import AgentResult
from app.api.schemas import ChatFinal, ChatRequest

logger = logging.getLogger(__name__)

ERROR_MESSAGE = (
    "Tive um problema interno e não consegui concluir a resposta. "
    "Tente de novo em instantes; se continuar, procure a equipe de atendimento."
)

QueueItem = tuple[str, dict[str, Any]] | None


def _mark_retrieved(future: asyncio.Future[AgentResult | str]) -> None:
    # The worker already logged its failure; if the client left, nobody awaits the future.
    if not future.cancelled():
        future.exception()


async def chat_events(
    request: ChatRequest, run: Callable[[ChatRequest, ProgressListener], AgentResult | str],
) -> AsyncIterator[ServerSentEvent]:
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[QueueItem] = asyncio.Queue()

    def put(item: QueueItem) -> None:
        try:
            loop.call_soon_threadsafe(queue.put_nowait, item)
        except RuntimeError:  # event loop closed: server shutting down
            pass

    def work() -> AgentResult | str:
        try:
            return run(request, lambda event, data: put((event, data)))
        except Exception:
            logger.exception("chat worker failed")
            raise
        finally:
            put(None)  # end of progress events, success or not

    future = loop.run_in_executor(None, work)
    future.add_done_callback(_mark_retrieved)
    while (item := await queue.get()) is not None:
        event, data = item
        yield ServerSentEvent(event=event, data=data)

    try:
        result = await future
    except redis.RedisError:
        yield ServerSentEvent(event="error", data={
            "message": "Não foi possível acessar o histórico. Tente novamente em instantes.",
        })
        return
    except HTTPException as error:
        yield ServerSentEvent(event="error", data={"message": error.detail})
        return
    except Exception:  # noqa: BLE001 - any failure ends the stream; the worker logged it
        yield ServerSentEvent(event="error", data={"message": ERROR_MESSAGE})
        return
    if isinstance(result, str):
        yield ServerSentEvent(event="message_saved", data={"ticket_id": result})
        return

    final = ChatFinal(
        trace_id=result.trace.trace_id,
        answer=result.answer,
        cache_hit=result.trace.cache_hit,
        latency_ms=result.trace.latency_ms,
    )
    yield ServerSentEvent(event="final", data=final.model_dump(mode="json"))
