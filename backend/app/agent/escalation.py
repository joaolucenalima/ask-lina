"""Append-only store of human escalation tickets (SQLite)."""

from __future__ import annotations

import sqlite3
import uuid
from datetime import date, datetime
from pathlib import Path

from pydantic import BaseModel, field_validator

from app.timeutil import as_utc, utc_now


class Ticket(BaseModel):
    ticket_id: str
    created_at: datetime
    trace_id: str
    question: str
    reference_date: date
    category: str
    reason: str

    @field_validator("created_at")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return as_utc(value)


class EscalationStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS tickets (
                    ticket_id TEXT PRIMARY KEY,
                    created_at TEXT NOT NULL,
                    trace_id TEXT NOT NULL,
                    question TEXT NOT NULL,
                    reference_date TEXT NOT NULL,
                    category TEXT NOT NULL,
                    reason TEXT NOT NULL
                )
                """
            )

            connection.execute(
                """CREATE TABLE IF NOT EXISTS conversation_handoffs (
                    conversation_id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL
                )"""
            )

    def handoff(self, conversation_id: str) -> str | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT ticket_id FROM conversation_handoffs WHERE conversation_id = ?",
                (conversation_id,),
            ).fetchone()
        return row[0] if row else None

    def link(self, conversation_id: str, ticket_id: str) -> None:
        with self._connect() as connection:
            connection.execute(
                "INSERT OR IGNORE INTO conversation_handoffs VALUES (?, ?)",
                (conversation_id, ticket_id),
            )

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path)

    def create(
        self, trace_id: str, question: str, reference_date: date, category: str, reason: str,
        conversation_id: str | None = None,
    ) -> Ticket:
        ticket = Ticket(
            ticket_id=f"TCK-{uuid.uuid4().hex[:8].upper()}",
            created_at=utc_now(),
            trace_id=trace_id,
            question=question,
            reference_date=reference_date,
            category=category,
            reason=reason,
        )
        with self._connect() as connection:
            connection.execute(
                "INSERT INTO tickets VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    ticket.ticket_id, ticket.created_at.isoformat(), ticket.trace_id,
                    ticket.question, ticket.reference_date.isoformat(), ticket.category,
                    ticket.reason,
                ),
            )
            if conversation_id is not None:
                connection.execute(
                    "INSERT INTO conversation_handoffs VALUES (?, ?)",
                    (conversation_id, ticket.ticket_id),
                )
        return ticket

    def list(self, limit: int = 100) -> list[Ticket]:
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM tickets ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
        fields = list(Ticket.model_fields)
        return [Ticket.model_validate(dict(zip(fields, row, strict=True))) for row in rows]
