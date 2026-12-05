"""Conversations per session_id in Redis: short memory for the model and sidebar history.

The memory only helps the model understand what a follow-up refers to ("e se forem três?").
It is never a source of rules: every answer searches the base again and cites, and the output
guard never accepts a number or a promise because it appeared in an earlier turn. Turns whose
question had injection signals are stored for the history but never sent back to the model.

Keys (prefix `lina` by default):
    <p>:conv:<sid>          HASH  owner, created_at, updated_at, title
    <p>:conv:<sid>:turns    LIST  one JSON Turn per question, oldest first (capped)
    <p>:owner:<owner>:convs ZSET  sid -> last activity (epoch), for the sidebar

Each new turn renews the expiration of the three keys: a conversation disappears
`retention_days` after its LAST message (sliding TTL; 0 keeps it forever). The owner is the
hash of the anonymous cookie (app/api/owner.py); the agent itself never deals with owners.
Every method raises `redis.RedisError` when Redis is down: callers decide how to fail.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Callable
from datetime import date, datetime, timedelta
from typing import TYPE_CHECKING, Any, cast

import redis
from pydantic import BaseModel, field_validator
from redis.backoff import ExponentialBackoff
from redis.retry import Retry

from app.agent.schemas import Action
from app.timeutil import as_utc, utc_now

if TYPE_CHECKING:
    from app.config import Settings

SESSION_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
MAX_TURNS = 200
TITLE_CHARS = 80


class Turn(BaseModel):
    session_id: str
    created_at: datetime
    reference_date: date
    question: str
    answer: str  # plain text: what goes back to the model as context
    action: Action | None
    flagged: bool
    # Full answer for the history panel: LinaAnswer + trace_id + cache_hit (None if unknown).
    payload: dict[str, Any] | None = None

    @field_validator("created_at")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return as_utc(value)


class SessionSummary(BaseModel):
    session_id: str
    title: str
    started_at: datetime
    updated_at: datetime
    turns: int
    expires_at: datetime | None

    @field_validator("started_at", "updated_at", "expires_at")
    @classmethod
    def _utc(cls, value: datetime | None) -> datetime | None:
        return as_utc(value) if value is not None else None


def check_session_id(session_id: str) -> str:
    if not SESSION_ID.match(session_id):
        raise ValueError("session_id deve ter de 1 a 64 caracteres: letras, números, _ ou -")
    return session_id


def redis_client(url: str, timeout_seconds: float) -> redis.Redis:
    """Fail fast: one short retry. The default (several retries with backoff) would hold a
    question or /health for seconds while Redis is down."""
    return redis.Redis.from_url(
        url,
        decode_responses=True,
        socket_timeout=timeout_seconds,
        socket_connect_timeout=timeout_seconds,
        retry=Retry(ExponentialBackoff(cap=0.2, base=0.05), 1),
    )


def make_title(question: str) -> str:
    text = " ".join(question.split())
    return text if len(text) <= TITLE_CHARS else text[: TITLE_CHARS - 1].rstrip() + "…"


class ConversationMemory:
    def __init__(
        self,
        client: redis.Redis,
        prefix: str = "lina",
        retention_days: int = 3,
        clock: Callable[[], datetime] = utc_now,
    ) -> None:
        """`client` must use decode_responses=True. Building the object does not connect:
        Redis is only needed when a session is used."""
        self.client = client
        self.prefix = prefix
        self.retention = timedelta(days=retention_days) if retention_days > 0 else None
        self.clock = clock

    @classmethod
    def from_settings(cls, settings: Settings) -> ConversationMemory:
        client = redis_client(settings.redis_url, settings.redis_timeout_seconds)
        return cls(client, settings.redis_prefix, settings.memory_retention_days)

    # --- keys -----------------------------------------------------------------------------

    def _conversation(self, session_id: str) -> str:
        return f"{self.prefix}:conv:{check_session_id(session_id)}"

    def _turns(self, session_id: str) -> str:
        return f"{self._conversation(session_id)}:turns"

    def _owner_index(self, owner: str) -> str:
        return f"{self.prefix}:owner:{owner}:convs"

    def _now(self) -> datetime:
        return as_utc(self.clock().replace(microsecond=0))

    def _expire(self, pipe: Any, *keys: str) -> None:
        for key in keys:
            if self.retention is None:
                pipe.persist(key)
            else:
                pipe.expire(key, int(self.retention.total_seconds()))

    def _expires_at(self, updated_at: datetime) -> datetime | None:
        return updated_at + self.retention if self.retention else None

    # --- health ---------------------------------------------------------------------------

    def ping(self) -> bool:
        try:
            return bool(self.client.ping())
        except redis.RedisError:
            return False

    # --- ownership ------------------------------------------------------------------------

    def claim(self, session_id: str, owner: str) -> bool:
        """True if the conversation is new (now owned by `owner`) or already belongs to
        `owner`; False if it belongs to someone else or has turns but no owner."""
        key = self._conversation(session_id)
        if self.client.hsetnx(key, "owner", owner):
            if self.client.exists(self._turns(session_id)):
                # Turns written without an owner (e.g. the CLI): nobody may take them over.
                self.client.hdel(key, "owner")
                return False
            now = self._now().isoformat()
            pipe = self.client.pipeline(transaction=True)
            pipe.hsetnx(key, "created_at", now)
            pipe.hsetnx(key, "updated_at", now)
            self._expire(pipe, key)  # a claimed conversation that is never used also expires
            pipe.execute()
            return True
        return cast(str | None, self.client.hget(key, "owner")) == owner

    def conversation_id(self, session_id: str, owner: str) -> str | None:
        key = self._conversation(session_id)
        with self.client.pipeline() as pipe:
            while True:
                try:
                    pipe.watch(key)
                    if pipe.hget(key, "owner") != owner:
                        return None
                    existing = cast(str | None, pipe.hget(key, "conversation_id"))
                    if existing:
                        return existing
                    identifier = uuid.uuid4().hex
                    pipe.multi()
                    pipe.hset(key, "conversation_id", identifier)
                    pipe.execute()
                    return identifier
                except redis.WatchError:
                    continue

    # --- turns ----------------------------------------------------------------------------

    def append(
        self,
        session_id: str,
        reference_date: date,
        question: str,
        answer: str,
        action: Action | None,
        flagged: bool,
        payload: dict[str, Any] | None = None,
    ) -> None:
        now = self._now()
        turn = Turn(
            session_id=check_session_id(session_id), created_at=now,
            reference_date=reference_date, question=question, answer=answer, action=action,
            flagged=flagged, payload=payload,
        )
        key, turns = self._conversation(session_id), self._turns(session_id)
        owner = cast(str | None, self.client.hget(key, "owner"))
        pipe = self.client.pipeline(transaction=True)
        pipe.rpush(turns, turn.model_dump_json())
        pipe.ltrim(turns, -MAX_TURNS, -1)
        pipe.hsetnx(key, "created_at", now.isoformat())
        pipe.hsetnx(key, "title", make_title(question))
        pipe.hset(key, "updated_at", now.isoformat())
        keys = [key, turns]
        if owner:
            index = self._owner_index(owner)
            pipe.zadd(index, {session_id: now.timestamp()})
            keys.append(index)
        self._expire(pipe, *keys)  # sliding TTL: every message restarts the clock
        pipe.execute()

    def messages(self, session_id: str) -> list[Turn]:
        """Every stored turn, oldest first, flagged ones included (the person's own words)."""
        rows = cast(list[str], self.client.lrange(self._turns(session_id), 0, -1))
        return [Turn.model_validate_json(row) for row in rows]

    def recent(self, session_id: str, limit: int) -> list[Turn]:
        """The last `limit` unflagged turns of the session, oldest first (model context)."""
        if limit <= 0:
            return []
        return [turn for turn in self.messages(session_id) if not turn.flagged and turn.action is not None][-limit:]

    def owner_of(self, session_id: str) -> str | None:
        return cast(str | None, self.client.hget(self._conversation(session_id), "owner"))

    def summary(self, session_id: str) -> SessionSummary | None:
        key = self._conversation(session_id)
        pipe = self.client.pipeline(transaction=False)
        pipe.hgetall(key)
        pipe.llen(self._turns(session_id))
        meta, count = cast(tuple[dict[str, str], int], tuple(pipe.execute()))
        if not meta or not count:
            return None
        updated_at = as_utc(datetime.fromisoformat(meta["updated_at"]))
        return SessionSummary(
            session_id=session_id,
            title=meta.get("title", ""),
            started_at=datetime.fromisoformat(meta["created_at"]),
            updated_at=updated_at,
            turns=count,
            expires_at=self._expires_at(updated_at),
        )

    def sessions(self, owner: str, limit: int = 50) -> list[SessionSummary]:
        """The owner's conversations with at least one turn, most recent activity first."""
        index = self._owner_index(owner)
        if self.retention is not None:
            cutoff = (self._now() - self.retention).timestamp()
            self.client.zremrangebyscore(index, "-inf", f"({cutoff}")
        ids = cast(list[str], self.client.zrevrange(index, 0, max(0, limit - 1)))
        summaries = []
        for session_id in ids:
            summary = self.summary(session_id)
            if summary is None:  # expired in Redis before the index noticed
                self.client.zrem(index, session_id)
                continue
            summaries.append(summary)
        return summaries

    def clear(self, session_id: str) -> int:
        """Delete the conversation and its turns; returns how many turns were removed."""
        key, turns = self._conversation(session_id), self._turns(session_id)
        owner = self.owner_of(session_id)
        pipe = self.client.pipeline(transaction=True)
        pipe.llen(turns)
        pipe.delete(key, turns)
        if owner:
            pipe.zrem(self._owner_index(owner), session_id)
        return int(pipe.execute()[0])
