"""Schemas for the model's final answer, the answer returned to the user and the run trace."""

from __future__ import annotations

from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

Action = Literal["answer", "abstain_and_escalate", "keep_sources"]
EscalationCategory = Literal[
    "no_evidence", "conflict", "injection", "technical_error", "out_of_scope"
]
ACTIONS: tuple[Action, ...] = ("answer", "abstain_and_escalate", "keep_sources")
ESCALATION_CATEGORIES: tuple[EscalationCategory, ...] = (
    "no_evidence", "conflict", "injection", "technical_error", "out_of_scope",
)


class Citation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    chunk_id: str
    doc_id: str
    version: str
    item: str
    excerpt: str


class ModelAnswer(BaseModel):
    """Exactly what the model must return (structured output). The reference date and the
    ticket are added by the code, never by the model."""

    model_config = ConfigDict(extra="forbid")

    action: Action
    answer: str
    citations: list[Citation]
    limitations: str
    escalation_reason: str | None
    escalation_category: EscalationCategory | None


# Hand-written JSON Schema sent as output_config.format. Kept explicit (strict-friendly:
# every property required, no extra properties) and checked against ModelAnswer by a test.
MODEL_ANSWER_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "action": {"type": "string", "enum": list(ACTIONS)},
        "answer": {"type": "string"},
        "citations": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "chunk_id": {"type": "string"},
                    "doc_id": {"type": "string"},
                    "version": {"type": "string"},
                    "item": {"type": "string"},
                    "excerpt": {"type": "string"},
                },
                "required": ["chunk_id", "doc_id", "version", "item", "excerpt"],
                "additionalProperties": False,
            },
        },
        "limitations": {"type": "string"},
        "escalation_reason": {"type": ["string", "null"]},
        "escalation_category": {
            "anyOf": [
                {"type": "string", "enum": list(ESCALATION_CATEGORIES)},
                {"type": "null"},
            ]
        },
    },
    "required": [
        "action", "answer", "citations", "limitations", "escalation_reason",
        "escalation_category",
    ],
    "additionalProperties": False,
}


class LinaAnswer(BaseModel):
    """The answer delivered to the user, after the guards ran."""

    action: Action
    answer: str
    citations: list[Citation]
    limitations: str
    reference_date: date
    escalation_reason: str | None = None
    escalation_category: EscalationCategory | None = None
    ticket_id: str | None = None


class ToolCallRecord(BaseModel):
    name: str
    input: dict[str, Any]
    is_error: bool
    result_chunk_ids: list[str] = Field(default_factory=list)


class TokenUsage(BaseModel):
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_input_tokens: int = 0
    cache_creation_input_tokens: int = 0

    def add(self, usage: Any) -> None:
        self.input_tokens += usage.input_tokens or 0
        self.output_tokens += usage.output_tokens or 0
        self.cache_read_input_tokens += usage.cache_read_input_tokens or 0
        self.cache_creation_input_tokens += usage.cache_creation_input_tokens or 0


class GuardReport(BaseModel):
    # input guard
    input_flags: list[str] = Field(default_factory=list)
    input_rejected: str | None = None
    # retrieved text that tries to give orders: "<chunk_id>: <flags>"
    document_flags: list[str] = Field(default_factory=list)
    reinforcements: list[str] = Field(default_factory=list)  # "question" / "documents"
    # output guard
    valid_citations: int = 0
    dropped_citations: list[str] = Field(default_factory=list)
    fixed_citations: list[str] = Field(default_factory=list)  # metadata taken from the chunk
    blocking_problems: list[str] = Field(default_factory=list)
    number_problems: list[str] = Field(default_factory=list)
    promise_problems: list[str] = Field(default_factory=list)
    converted_to_abstention: bool = False


ApiFailureKind = Literal[
    "rate_limit", "overloaded", "server_error", "timeout", "connection", "bad_request",
    "authentication", "permission", "not_found", "request_too_large", "client_error",
    "credentials", "other",
]


class ApiFailure(BaseModel):
    """One failed call to the Anthropic API, classified by the typed SDK exception."""

    kind: ApiFailureKind
    status_code: int | None = None
    error_type: str | None = None  # "error.type" from the body, e.g. "overloaded_error"
    request_id: str | None = None
    transient: bool = False  # worth trying again (429, 5xx/529, timeout, connection)
    # Raised by an "error" event after HTTP 200: the SDK retries only before the stream starts,
    # so these get one extra attempt from the loop.
    mid_stream: bool = False
    detail: str = ""


class AgentTrace(BaseModel):
    trace_id: str
    question: str
    reference_date: date
    model: str
    effort: str
    prompt_version: str
    corpus_version: str
    session_id: str | None = None
    history_turns: int = 0  # previous turns of the session sent to the model
    cache_hit: bool = False  # answer served from the response cache (no model call)
    cached_trace_id: str | None = None  # trace that produced the cached answer
    cache_stored: bool = False  # this answer was written to the response cache
    memory_unavailable: bool = False  # Redis down: no conversation history read or written
    iterations: int = 0
    stop_reasons: list[str] = Field(default_factory=list)
    tool_calls: list[ToolCallRecord] = Field(default_factory=list)
    retrieved_chunk_ids: list[str] = Field(default_factory=list)
    usage: TokenUsage = Field(default_factory=TokenUsage)
    model_answer: ModelAnswer | None = None
    guard: GuardReport = Field(default_factory=GuardReport)
    api_failures: list[ApiFailure] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)
    latency_ms: int = 0


class AgentResult(BaseModel):
    answer: LinaAnswer
    trace: AgentTrace
