"""Live progress of one question, for streaming clients (phase 9).

`LinaAgent.answer(..., listener=...)` calls the listener with ("status" | "passages" | "delta",
data) while it works. Only the final `LinaAnswer`, which has passed the output guard, is
authoritative: the "delta" text is a draft of the model's `answer` field, and the final answer
may replace it with an abstention. Drafts are never sent when the question or a retrieved
passage carries injection signals, so an instruction the model obeyed by mistake is not shown
even for a moment.

The listener runs in the agent's thread and must be quick; an exception inside it is logged
and ignored, so a broken client never changes the answer.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterable, Mapping
from typing import Any

import jiter

from app.retrieval.hybrid import RetrievedPassage

ProgressListener = Callable[[str, dict[str, Any]], None]

logger = logging.getLogger(__name__)

# Where each document's text lives, as the client reads it ("Buscando no regulamento…").
_IN_DOCUMENT = {
    "regulamento": "no regulamento",
    "taxas": "na tabela de taxas",
    "kyc": "na política de cadastro",
    "faq": "na FAQ",
}
_OF_DOCUMENT = {
    "regulamento": "do regulamento",
    "taxas": "da tabela de taxas",
    "kyc": "da política de cadastro",
    "faq": "da FAQ",
}


def tool_status(name: str, tool_input: Mapping[str, Any]) -> tuple[str, str]:
    """(stage, message in PT-BR) announced before a tool runs."""
    doc_id = tool_input.get("doc_id")
    if name == "search_passages":
        return "searching", f"Buscando {_IN_DOCUMENT.get(str(doc_id), 'nos documentos')}…"
    if name == "get_item":
        of_document = _OF_DOCUMENT.get(str(doc_id), "do documento")
        return "reading", f"Lendo o item {tool_input.get('item', '')} {of_document}…"
    if name == "list_effective_documents":
        return "listing", "Conferindo os documentos vigentes na data…"
    if name == "calculate":
        return "calculating", "Fazendo as contas…"
    return "working", "Consultando a base…"


def passage_summary(passage: RetrievedPassage) -> dict[str, Any]:
    """What the client shows of a source found: metadata only, never the text."""
    return {
        "chunk_id": passage.chunk_id,
        "doc_id": passage.doc_id,
        "doc_title": passage.doc_title,
        "version": passage.version,
        "item": passage.item,
        "title": passage.title,
        "status": passage.status,
        "effective_from": passage.effective_from.isoformat(),
        "effective_until": (
            passage.effective_until.isoformat() if passage.effective_until else None
        ),
    }


def draft_answer(snapshot: str) -> str | None:
    """The `answer` field of a JSON answer still being written, or None if not there yet."""
    if not snapshot.strip():
        return None
    try:
        parsed = jiter.from_json(snapshot.encode("utf-8"), partial_mode="trailing-strings")
    except ValueError:
        return None
    value = parsed.get("answer") if isinstance(parsed, dict) else None
    return value if isinstance(value, str) else None


class Progress:
    """Turns the loop's milestones into listener events. A no-op without a listener."""

    def __init__(self, listener: ProgressListener | None = None) -> None:
        self.listener = listener
        self.attempt = 0
        self.drafts_allowed = True
        self._sent = 0

    @property
    def enabled(self) -> bool:
        return self.listener is not None

    def emit(self, event: str, **data: Any) -> None:
        if self.listener is None:
            return
        try:
            self.listener(event, data)
        except Exception:  # a broken client must never change the answer
            logger.exception("progress listener failed on %s", event)

    def status(self, stage: str, message: str, **extra: Any) -> None:
        self.emit("status", stage=stage, message=message, **extra)

    def tools(self, blocks: Iterable[Any]) -> None:
        for block in blocks:
            if getattr(block, "type", None) == "tool_use":
                tool_input = block.input if isinstance(block.input, dict) else {}
                stage, message = tool_status(block.name, tool_input)
                self.status(stage, message, tool=block.name)

    def passages(self, passages: list[RetrievedPassage]) -> None:
        if passages:
            self.emit("passages", passages=[passage_summary(p) for p in passages])

    def new_attempt(self) -> None:
        """Each model call writes a new draft; the client replaces the previous one."""
        self.attempt += 1
        self._sent = 0

    def text(self, snapshot: str) -> None:
        if not self.enabled or not self.drafts_allowed:
            return
        answer = draft_answer(snapshot)
        if answer is None or len(answer) <= self._sent:
            return
        self.emit("delta", text=answer[self._sent:], attempt=self.attempt)
        self._sent = len(answer)
