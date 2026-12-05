"""Timestamps: always timezone-aware UTC, so the browser can show them in the user's own zone."""

from __future__ import annotations

from datetime import UTC, datetime


def utc_now() -> datetime:
    return datetime.now(UTC).replace(microsecond=0)


def as_utc(value: datetime) -> datetime:
    """The same instant in UTC. A naive value (stored before timestamps carried a zone) is
    read as the server's local time, which is what `datetime.now()` wrote."""
    return value.astimezone(UTC)
