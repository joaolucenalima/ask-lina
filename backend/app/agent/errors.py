"""Failure classification for the agent (phase 6).

Retries are the SDK's job: before the stream starts it retries 408/409/429/5xx (529 included)
and connection errors up to `max_retries` times, with exponential backoff that honors the
`retry-after`/`retry-after-ms` headers. 400/401/403/404/413 are never retried. This module only
classifies what still reached the loop, most specific class first, so the trace and the ticket
say what happened. The one case the SDK cannot retry is an `error` event inside a stream that
already returned HTTP 200: the loop gives those a single extra attempt.
"""

from __future__ import annotations

import anthropic

from app.agent.schemas import ApiFailure, ApiFailureKind

# "error.type" values of a mid-stream error event that are worth one more attempt.
_TRANSIENT_STREAM_TYPES: dict[str, ApiFailureKind] = {
    "overloaded_error": "overloaded",
    "rate_limit_error": "rate_limit",
    "api_error": "server_error",
    "timeout_error": "timeout",
}

_DESCRIPTIONS: dict[ApiFailureKind, str] = {
    "rate_limit": "limite de requisições da API (429)",
    "overloaded": "API sobrecarregada (529)",
    "server_error": "erro interno da API",
    "timeout": "tempo limite da requisição esgotado",
    "connection": "falha de conexão com a API",
    "bad_request": "requisição recusada pela API (400)",
    "authentication": "chave da API inválida (401)",
    "permission": "chave sem permissão (403)",
    "not_found": "modelo ou endpoint não encontrado (404)",
    "request_too_large": "requisição grande demais (413)",
    "client_error": "erro de requisição",
    "credentials": "credenciais da API ausentes ou inválidas",
    "other": "erro do cliente Anthropic",
}


class ToolFailure(Exception):
    """A tool broke unexpectedly (e.g. the retrieval index failed). Unlike a bad tool input,
    this is not sent back to the model: the agent must not go on without its sources."""

    def __init__(self, tool_name: str, cause: BaseException) -> None:
        super().__init__(f"{tool_name}: {type(cause).__name__}")
        self.tool_name = tool_name
        self.cause = cause


def classify_api_error(error: anthropic.AnthropicError) -> ApiFailure:
    """Map a typed SDK exception to an ApiFailure (most specific class first)."""
    if isinstance(error, anthropic.APITimeoutError):  # subclass of APIConnectionError
        return ApiFailure(kind="timeout", transient=True, detail=type(error).__name__)
    if isinstance(error, anthropic.APIConnectionError):
        return ApiFailure(kind="connection", transient=True, detail=type(error).__name__)
    if isinstance(error, anthropic.APIStatusError):
        return _classify_status(error)
    if isinstance(error, anthropic.CredentialsError):
        return ApiFailure(kind="credentials", detail=type(error).__name__)
    return ApiFailure(kind="other", detail=type(error).__name__)


def _classify_status(error: anthropic.APIStatusError) -> ApiFailure:
    base = ApiFailure(
        kind="other",
        status_code=error.status_code,
        error_type=error.type,
        request_id=error.request_id,
        detail=error.api_message or "",
    )
    if error.status_code < 400:
        # "error" event after the stream had started with HTTP 200 (SDK did not retry).
        stream_kind = _TRANSIENT_STREAM_TYPES.get(error.type or "")
        return base.model_copy(update={
            "kind": stream_kind or "other", "transient": stream_kind is not None,
            "mid_stream": True,
        })
    kind: ApiFailureKind
    transient = False
    if isinstance(error, anthropic.RateLimitError):
        kind, transient = "rate_limit", True
    elif isinstance(error, anthropic.OverloadedError):
        kind, transient = "overloaded", True
    elif isinstance(error, anthropic.InternalServerError):
        kind, transient = "server_error", True
    elif isinstance(error, anthropic.RequestTimeoutError):
        kind, transient = "timeout", True
    elif isinstance(error, anthropic.BadRequestError):
        kind = "bad_request"
    elif isinstance(error, anthropic.AuthenticationError):
        kind = "authentication"
    elif isinstance(error, anthropic.PermissionDeniedError):
        kind = "permission"
    elif isinstance(error, anthropic.NotFoundError):
        kind = "not_found"
    elif isinstance(error, anthropic.ContentTooLargeError):
        kind = "request_too_large"
    else:
        kind = "client_error"
    return base.model_copy(update={"kind": kind, "transient": transient})


def describe_failure(failure: ApiFailure, max_retries: int) -> str:
    """Short PT-BR description for the trace and the ticket (no secrets, no user text)."""
    text = _DESCRIPTIONS[failure.kind]
    if failure.mid_stream:
        text += " durante o streaming"
    elif failure.transient:
        text += f" depois de até {max_retries} novas tentativas do SDK"
    elif failure.status_code is None or failure.status_code >= 400:
        text += " (sem nova tentativa)"
    extras = [
        value for value in (
            f"status {failure.status_code}" if failure.status_code else None,
            failure.error_type,
            f"request_id {failure.request_id}" if failure.request_id else None,
        ) if value
    ]
    return f"{text} [{', '.join(extras)}]" if extras else text
