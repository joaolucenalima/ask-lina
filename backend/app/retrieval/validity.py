"""Decide whether a chunk is in force on a reference date. The model never decides this."""

from __future__ import annotations

from datetime import date
from typing import Literal, Protocol

from app.corpus.models import Chunk

Status = Literal["effective", "superseded", "future"]


class HasValidity(Protocol):
    """A chunk or a whole document: anything with a validity window."""

    @property
    def effective_from(self) -> date: ...

    @property
    def effective_until(self) -> date | None: ...


def status_at(chunk: HasValidity, reference_date: date) -> Status:
    if reference_date < chunk.effective_from:
        return "future"
    if chunk.effective_until is not None and reference_date > chunk.effective_until:
        return "superseded"
    return "effective"


def is_effective(chunk: Chunk, reference_date: date) -> bool:
    return status_at(chunk, reference_date) == "effective"
