"""Application settings loaded from environment variables (prefix LINA_) and backend/.env."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import AliasChoices, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="LINA_",
        env_file=(REPO_ROOT / "backend" / ".env", ".env"),
        extra="ignore",
    )

    corpus_dir: Path = REPO_ROOT / "corpus" / "official"
    scenarios_dir: Path = REPO_ROOT / "corpus" / "scenarios"
    cache_dir: Path = REPO_ROOT / ".cache"
    data_dir: Path = REPO_ROOT / ".data"  # SQLite (escalation tickets); outside git

    embedding_model: str = "intfloat/multilingual-e5-small"
    retrieval_top_n: int = 5
    retrieval_candidates: int = 20
    rrf_k: int = 60

    # Read from ANTHROPIC_API_KEY (environment or backend/.env) and passed to the client.
    anthropic_api_key: SecretStr | None = Field(default=None, validation_alias="ANTHROPIC_API_KEY")

    logfire_enabled: bool = False
    logfire_token: SecretStr | None = Field(default=None, validation_alias="LOGFIRE_TOKEN")

    agent_model: str = "claude-haiku-5-5"
    agent_effort: Literal["low", "medium", "high", "xhigh", "max"] = "medium"
    agent_max_tokens: int = 16000
    agent_max_iterations: int = 6
    # Per-request timeout (each SDK attempt); the SDK retries 408/409/429/5xx and connection
    # errors up to anthropic_max_retries times with backoff, honoring retry-after.
    anthropic_timeout_seconds: float = 60.0
    anthropic_connect_timeout_seconds: float = 10.0
    anthropic_max_retries: int = 3

    # Robustness, cache and memory (phase 6)
    # Answers approved by the output guard, keyed by question + date + corpus/prompt/model/effort.
    response_cache_enabled: bool = True
    # Short conversation memory per session_id: only to resolve references, never a rule source.
    memory_max_turns: int = 3
    memory_answer_chars: int = 600
    # Conversations (memory + sidebar history) live in Redis and expire this many days after
    # their last message (sliding TTL); 0 keeps them forever.
    memory_retention_days: int = 3
    redis_url: str = "redis://localhost:6379/0"
    redis_prefix: str = "lina"
    redis_timeout_seconds: float = 2.0

    # Tracing (phase 7): daily JSONL files, one line per event, personal data masked.
    trace_enabled: bool = True
    trace_dir: Path | None = None  # default: <data_dir>/traces
    trace_retention_days: int = 30  # 0 keeps every file
    git_commit: str | None = None  # overrides `git rev-parse` (e.g. in a container without .git)

    # LLM-as-judge for the evals (phase 8). A stronger model than the agent avoids self-bias.
    judge_model: str = Field(
        default="claude-opus-5-5", validation_alias=AliasChoices("JUDGE_MODEL", "LINA_JUDGE_MODEL")
    )
    judge_effort: Literal["low", "medium", "high"] = Field(
        default="low", validation_alias=AliasChoices("JUDGE_EFFORT", "LINA_JUDGE_EFFORT")
    )
    judge_max_tokens: int = 8000
    # Server-side refusal fallback ("default" routing); the served model is recorded per case.
    judge_fallbacks: bool = True

    # HTTP API (phase 9). Origins as JSON in the environment: '["http://localhost:5173"]'.
    api_cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    # Requests per session (or per client address without a session) in a sliding window.
    api_rate_limit_requests: int = 10
    api_rate_limit_window_seconds: float = 60.0
    # Transport cap only: above max_question_chars the input guard still abstains with a ticket.
    api_max_question_chars: int = 8000
    # Build the index and the agent when the server starts (tests inject their own agent).
    api_load_agent: bool = True
    # Anonymous owner cookie that isolates each person's conversations (no login). Set to true
    # behind HTTPS so the cookie is never sent in clear text.
    api_owner_cookie_secure: bool = False
    # Dev: GET /api/traces also lists, and the detail opens, traces that belong to no owner (CLI,
    # evals, API without a session). Off keeps strict per-owner isolation.
    api_local_traces: bool = False

    @property
    def resolved_trace_dir(self) -> Path:
        return self.trace_dir or self.data_dir / "traces"

    # Guardrails (phase 5)
    max_question_chars: int = 2000
    # How the operator reminder reaches the model when an injection signal is found:
    # "system" = mid-conversation system message (operator channel, keeps the cache);
    # "user" = fallback text block inside the user turn, if the API rejects the first.
    guard_reinforcement_channel: Literal["system", "user"] = "system"


@lru_cache
def get_settings() -> Settings:
    return Settings()
