"""Response cache (SQLite): repeated questions skip the model (phase 6).

Key = sha256 of the normalized question + reference date + CORPUS_VERSION + PROMPT_VERSION +
model + effort. A new corpus, prompt, model or effort changes the key, so old entries are
never served (they are only left behind; `clear` removes everything).

What is stored is decided by the agent: only answers approved by the output guard, without
injection signals and without conversation history. Abstentions are never cached, because each
one must open its own ticket.
"""

from __future__ import annotations

import hashlib
import re
import sqlite3
from datetime import date, datetime
from pathlib import Path

from pydantic import BaseModel

from app.agent.guards.input_guard import normalize_text
from app.agent.schemas import LinaAnswer
from app.timeutil import utc_now

_SPACES = re.compile(r"\s+")


class CachedAnswer(BaseModel):
    answer: LinaAnswer
    trace_id: str
    created_at: datetime
    hits: int


def normalize_question(question: str) -> str:
    """Same normalization as the input guard, plus case and spacing folded."""
    return _SPACES.sub(" ", normalize_text(question)).strip().casefold()


def cache_key(
    question: str,
    reference_date: date,
    corpus_version: str,
    prompt_version: str,
    model: str,
    effort: str,
) -> str:
    parts = [
        normalize_question(question), reference_date.isoformat(), corpus_version,
        prompt_version, model, effort,
    ]
    return hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest()


class ResponseCache:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS response_cache (
                    cache_key TEXT PRIMARY KEY,
                    created_at TEXT NOT NULL,
                    trace_id TEXT NOT NULL,
                    corpus_version TEXT NOT NULL,
                    prompt_version TEXT NOT NULL,
                    model TEXT NOT NULL,
                    effort TEXT NOT NULL,
                    answer_json TEXT NOT NULL,
                    hits INTEGER NOT NULL DEFAULT 0
                )
                """
            )

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path)

    def get(self, key: str) -> CachedAnswer | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT answer_json, trace_id, created_at, hits FROM response_cache "
                "WHERE cache_key = ?",
                (key,),
            ).fetchone()
            if row is None:
                return None
            connection.execute(
                "UPDATE response_cache SET hits = hits + 1 WHERE cache_key = ?", (key,)
            )
        answer_json, trace_id, created_at, hits = row
        return CachedAnswer(
            answer=LinaAnswer.model_validate_json(answer_json),
            trace_id=trace_id,
            created_at=datetime.fromisoformat(created_at),
            hits=hits + 1,
        )

    def put(
        self,
        key: str,
        answer: LinaAnswer,
        trace_id: str,
        corpus_version: str,
        prompt_version: str,
        model: str,
        effort: str,
    ) -> None:
        if answer.action == "abstain_and_escalate" or answer.ticket_id:
            raise ValueError("abstenções não entram no cache de respostas")
        with self._connect() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO response_cache "
                "(cache_key, created_at, trace_id, corpus_version, prompt_version, model, effort,"
                " answer_json, hits) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)",
                (
                    key, utc_now().isoformat(), trace_id,
                    corpus_version, prompt_version, model, effort, answer.model_dump_json(),
                ),
            )

    def count(self) -> int:
        with self._connect() as connection:
            return int(connection.execute("SELECT COUNT(*) FROM response_cache").fetchone()[0])

    def clear(self) -> int:
        with self._connect() as connection:
            return connection.execute("DELETE FROM response_cache").rowcount
