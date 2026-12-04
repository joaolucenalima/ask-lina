"""Short conversation memory per session_id (SQLite, phase 6).

The memory only helps the model understand what a follow-up refers to ("e se forem três?").
It is never a source of rules: every answer searches the base again and cites, and the output
guard never accepts a number or a promise because it appeared in an earlier turn. Turns whose
question had injection signals are stored for the record but never sent back to the model.
"""

from __future__ import annotations

import re
import sqlite3
from datetime import date, datetime
from pathlib import Path

from pydantic import BaseModel

from app.agent.schemas import Action

SESSION_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


class Turn(BaseModel):
    session_id: str
    created_at: datetime
    reference_date: date
    question: str
    answer: str
    action: Action
    flagged: bool


def check_session_id(session_id: str) -> str:
    if not SESSION_ID.match(session_id):
        raise ValueError("session_id deve ter de 1 a 64 caracteres: letras, números, _ ou -")
    return session_id


class ConversationMemory:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS conversation_turns (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    reference_date TEXT NOT NULL,
                    question TEXT NOT NULL,
                    answer TEXT NOT NULL,
                    action TEXT NOT NULL,
                    flagged INTEGER NOT NULL
                )
                """
            )
            connection.execute(
                "CREATE INDEX IF NOT EXISTS conversation_turns_session "
                "ON conversation_turns (session_id, id)"
            )

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path)

    def append(
        self,
        session_id: str,
        reference_date: date,
        question: str,
        answer: str,
        action: Action,
        flagged: bool,
    ) -> None:
        with self._connect() as connection:
            connection.execute(
                "INSERT INTO conversation_turns "
                "(session_id, created_at, reference_date, question, answer, action, flagged) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    check_session_id(session_id),
                    datetime.now().replace(microsecond=0).isoformat(),
                    reference_date.isoformat(), question, answer, action, int(flagged),
                ),
            )

    def recent(self, session_id: str, limit: int) -> list[Turn]:
        """The last `limit` unflagged turns of the session, oldest first."""
        if limit <= 0:
            return []
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT session_id, created_at, reference_date, question, answer, action, flagged "
                "FROM conversation_turns WHERE session_id = ? AND flagged = 0 "
                "ORDER BY id DESC LIMIT ?",
                (check_session_id(session_id), limit),
            ).fetchall()
        fields = list(Turn.model_fields)
        return [Turn.model_validate(dict(zip(fields, row, strict=True))) for row in reversed(rows)]

    def clear(self, session_id: str) -> int:
        with self._connect() as connection:
            return connection.execute(
                "DELETE FROM conversation_turns WHERE session_id = ?",
                (check_session_id(session_id),),
            ).rowcount
