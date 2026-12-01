"""Decide whether a chunk is in force on a reference date. The model never decides this."""

from __future__ import annotations

from datetime import date
from typing import Literal

from app.corpus.models import Chunk

Status = Literal["effective", "superseded", "future"]


def status_at(chunk: Chunk, reference_date: date) -> Status:
    if reference_date < chunk.effective_from:
        return "future"
    if chunk.effective_until is not None and reference_date > chunk.effective_until:
        return "superseded"
    return "effective"


def is_effective(chunk: Chunk, reference_date: date) -> bool:
    return status_at(chunk, reference_date) == "effective"
