"""Local JSONL traces (phase 7): one line per event, grouped by trace_id.

Files are append-only and daily (`<trace_dir>/traces-YYYY-MM-DD.jsonl`), so `tail` and `grep`
work and old days can be removed by retention. Every line has the trace_id, a sequence number,
a UTC timestamp and the milliseconds since the trace started. Fixed metadata (CORPUS_VERSION,
PROMPT_VERSION, model, effort, git commit) goes in the `trace.start` event.

Privacy: no secrets ever reach these records, and free text written by the user or the model
(question, tool queries, answers) passes through `redact`, which masks e-mail, CPF, CNPJ and
phone numbers. Retrieved passages are recorded by chunk_id, status and score, not by text.

Show traces from the terminal (from backend/):
    uv run python -m app.observability.tracing --last 10
    uv run python -m app.observability.tracing <trace_id> [--json]
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import threading
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from functools import lru_cache
from pathlib import Path
from time import perf_counter
from typing import Any

from pydantic import BaseModel

from app.config import REPO_ROOT

TRACE_ID = re.compile(r"^[0-9a-f]{12}$")
FILE_PATTERN = re.compile(r"^traces-(\d{4}-\d{2}-\d{2})\.jsonl$")
MAX_TEXT_CHARS = 4000

# Order matters: the longer document patterns run before the shorter ones.
_REDACTIONS: tuple[tuple[re.Pattern[str], str], ...] = (
    # The domain ends in letters: "taxas@2.0#4.1" is a chunk_id, not an e-mail.
    (re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b"), "[email]"),
    (re.compile(r"\b\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2}\b"), "[cnpj]"),
    (re.compile(r"\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b"), "[cpf]"),
    # "(11) 98765-4321", "11 3456-7890", "98765-4321"; not "PRT-2026-0001" or ISO dates.
    (re.compile(r"(?:\+55\s?)?(?:\(\d{2}\)\s?|\b\d{2}\s)?(?<![\d-])9?\d{4}-\d{4}\b"),
     "[telefone]"),
    (re.compile(r"\b\d{10,11}\b"), "[telefone]"),
)


def redact(text: str) -> str:
    """Mask personal data in free text before it is written to a trace (best effort)."""
    for pattern, replacement in _REDACTIONS:
        text = pattern.sub(replacement, text)
    if len(text) > MAX_TEXT_CHARS:
        text = text[:MAX_TEXT_CHARS] + " [...]"
    return text


def redact_values(data: dict[str, Any]) -> dict[str, Any]:
    """Redact every string value of a flat mapping (e.g. tool inputs)."""
    return {key: redact(value) if isinstance(value, str) else value for key, value in data.items()}


class GitRevision(BaseModel):
    commit: str | None
    dirty: bool | None


@lru_cache(maxsize=1)
def git_revision() -> GitRevision:
    """Commit of the running code (None outside a git checkout)."""
    def git(*args: str) -> str:
        return subprocess.run(
            ["git", *args],
            cwd=REPO_ROOT, capture_output=True, text=True, timeout=5, check=True,
        ).stdout.strip()

    try:
        commit = git("rev-parse", "--short=12", "HEAD")
        dirty = bool(git("status", "--porcelain", "--untracked-files=no"))
    except (OSError, subprocess.SubprocessError):
        return GitRevision(commit=None, dirty=None)
    return GitRevision(commit=commit, dirty=dirty)


class TraceEvent(BaseModel):
    trace_id: str
    seq: int
    ts: datetime
    elapsed_ms: int
    event: str
    data: dict[str, Any]


class TraceSummary(BaseModel):
    trace_id: str
    ts: datetime
    origin: str | None
    question: str | None
    action: str | None
    latency_ms: int | None


class TraceDigest(BaseModel):
    """One trace in a listing: its start and its final event."""

    trace_id: str
    ts: datetime
    origin: str  # "api", "cli", "eval", "app"
    session_id: str | None
    question: str
    reference_date: str
    action: str | None
    escalation_category: str | None
    cache_hit: bool
    latency_ms: int | None
    tokens_total: int | None
    tokens_cached: int | None


def check_trace_id(trace_id: str) -> str:
    if not TRACE_ID.match(trace_id):
        raise ValueError("trace_id deve ter 12 caracteres hexadecimais")
    return trace_id


class TraceStore:
    """Thread-safe writer and reader of the daily JSONL files."""

    def __init__(self, directory: Path, retention_days: int = 30) -> None:
        self.directory = directory
        self.retention_days = retention_days
        self._lock = threading.Lock()
        directory.mkdir(parents=True, exist_ok=True)
        self.prune()

    def recorder(self, trace_id: str) -> TraceRecorder:
        return TraceRecorder(self, check_trace_id(trace_id))

    def path_for(self, day: date) -> Path:
        return self.directory / f"traces-{day.isoformat()}.jsonl"

    def write(self, event: TraceEvent) -> None:
        line = json.dumps(event.model_dump(mode="json"), ensure_ascii=False) + "\n"
        with self._lock, self.path_for(event.ts.date()).open("a", encoding="utf-8") as file:
            file.write(line)

    def _files(self) -> list[tuple[date, Path]]:
        files = []
        for path in self.directory.iterdir():
            match = FILE_PATTERN.match(path.name)
            if match:
                files.append((date.fromisoformat(match.group(1)), path))
        return sorted(files, reverse=True)  # newest first

    def find(self, trace_id: str) -> list[TraceEvent]:
        """All events of a trace, in order. Empty when the trace does not exist (anymore)."""
        check_trace_id(trace_id)
        needle = f'"trace_id": "{trace_id}"'
        events: list[TraceEvent] = []
        for _, path in self._files():
            with path.open(encoding="utf-8") as file:
                events += [
                    TraceEvent.model_validate_json(line) for line in file if needle in line
                ]
            if any(event.event == "trace.start" for event in events):
                break  # a trace starts in the newest file that has its first event
        return sorted(events, key=lambda event: event.seq)

    def recent(self, limit: int = 20) -> list[TraceSummary]:
        """Latest traces (newest first), from their start and final events."""
        summaries: dict[str, TraceSummary] = {}
        for _, path in self._files():
            with path.open(encoding="utf-8") as file:
                for line in file:
                    event = TraceEvent.model_validate_json(line)
                    if event.event == "trace.start":
                        summaries[event.trace_id] = TraceSummary(
                            trace_id=event.trace_id, ts=event.ts,
                            origin=event.data.get("origin"), question=event.data.get("question"),
                            action=None, latency_ms=None,
                        )
                    elif event.event == "answer.final" and event.trace_id in summaries:
                        summary = summaries[event.trace_id]
                        summary.action = event.data.get("action")
                        summary.latency_ms = event.data.get("latency_ms")
            if len(summaries) >= limit:
                break
        return sorted(summaries.values(), key=lambda s: s.ts, reverse=True)[:limit]

    def scan(self, limit: int = 2000) -> list[TraceDigest]:
        """Digest of the newest traces that have an `answer.final`, read from the daily files
        newest first. Stops after the file that brings the count to `limit` (so it can return
        a little more), which bounds the cost; older traces are then not listed. Cheap
        substring checks avoid parsing the lines of other events."""
        digests: dict[str, TraceDigest] = {}
        finals: dict[str, TraceEvent] = {}
        for _, path in self._files():
            with path.open(encoding="utf-8") as file:
                for line in file:
                    if '"event": "trace.start"' not in line and '"event": "answer.final"' not in line:
                        continue
                    event = TraceEvent.model_validate_json(line)
                    if event.event == "trace.start":
                        digests[event.trace_id] = TraceDigest(
                            trace_id=event.trace_id, ts=event.ts,
                            origin=str(event.data.get("origin") or ""),
                            session_id=event.data.get("session_id"),
                            question=str(event.data.get("question") or ""),
                            reference_date=str(event.data.get("reference_date") or ""),
                            action=None, escalation_category=None, cache_hit=False,
                            latency_ms=None, tokens_total=None, tokens_cached=None,
                        )
                    else:
                        finals[event.trace_id] = event
            if len(finals) >= limit:
                break
        result = []
        for trace_id, final in finals.items():
            digest = digests.get(trace_id)
            if digest is None:  # the start lives in an older file than the limit reached
                continue
            data = final.data
            usage = data.get("usage") or {}
            digest.action = data.get("action")
            digest.escalation_category = data.get("escalation_category")
            digest.cache_hit = bool(data.get("cache_hit"))
            digest.latency_ms = data.get("latency_ms")
            digest.tokens_total = sum(v for v in usage.values() if isinstance(v, int))
            digest.tokens_cached = int(usage.get("cache_read_input_tokens") or 0)
            result.append(digest)
        return result

    def prune(self, today: date | None = None) -> int:
        """Delete daily files older than the retention window."""
        if self.retention_days <= 0:
            return 0
        limit = (today or datetime.now(UTC).date()) - timedelta(days=self.retention_days)
        removed = 0
        for day, path in self._files():
            if day < limit:
                path.unlink(missing_ok=True)
                removed += 1
        return removed


class TraceRecorder:
    """Emits the events of one trace (one question). Not shared between threads."""

    def __init__(self, store: TraceStore | None, trace_id: str) -> None:
        self.store = store
        self.trace_id = trace_id
        self._seq = 0
        self._started = perf_counter()

    def emit(self, event: str, **data: Any) -> None:
        if self.store is None:
            return
        self._seq += 1
        self.store.write(
            TraceEvent(
                trace_id=self.trace_id,
                seq=self._seq,
                ts=datetime.now(UTC),
                elapsed_ms=int((perf_counter() - self._started) * 1000),
                event=event,
                data=data,
            )
        )


def null_recorder(trace_id: str) -> TraceRecorder:
    """Recorder that writes nothing (tracing disabled)."""
    return TraceRecorder(None, trace_id)


# --- terminal viewer ------------------------------------------------------------------------


def format_events(events: Sequence[TraceEvent]) -> str:
    lines = []
    for event in events:
        data = json.dumps(event.data, ensure_ascii=False, separators=(", ", "="))
        lines.append(f"{event.seq:>3} +{event.elapsed_ms:>6} ms  {event.event:<20} {data}")
    return "\n".join(lines)


def main(argv: Sequence[str] | None = None) -> int:
    from app.config import get_settings

    parser = argparse.ArgumentParser(
        prog="python -m app.observability.tracing", description="Mostra traces da Lina."
    )
    parser.add_argument("trace_id", nargs="?", help="trace a mostrar (12 caracteres hex)")
    parser.add_argument("--last", type=int, default=10, help="lista os últimos N traces")
    parser.add_argument("--json", action="store_true", help="imprime os eventos em JSON")
    args = parser.parse_args(argv)

    settings = get_settings()
    store = TraceStore(settings.resolved_trace_dir, settings.trace_retention_days)
    if args.trace_id is None:
        for summary in store.recent(args.last):
            print(
                f"{summary.trace_id}  {summary.ts:%Y-%m-%d %H:%M:%S}  {summary.origin or '-':<5} "
                f"{summary.action or '-':<21} {(summary.question or '')[:70]}"
            )
        return 0
    try:
        events = store.find(args.trace_id)
    except ValueError as error:
        print(error, file=sys.stderr)
        return 2
    if not events:
        print(f"trace {args.trace_id} não encontrado em {store.directory}", file=sys.stderr)
        return 1
    if args.json:
        print(json.dumps([event.model_dump(mode="json") for event in events], ensure_ascii=False,
                         indent=2))
    else:
        print(format_events(events))
    return 0


if __name__ == "__main__":
    sys.exit(main())
