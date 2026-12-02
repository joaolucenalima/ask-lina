"""Logfire configuration and spans limited to explicitly selected metadata."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from functools import lru_cache
from typing import Any

import logfire
from pydantic import SecretStr

from app.config import REPO_ROOT


@lru_cache(maxsize=4)
def get_telemetry(enabled: bool = False, token: SecretStr | None = None) -> logfire.Logfire:
    return logfire.configure(
        local=True,
        send_to_logfire="if-token-present" if enabled else False,
        token=token.get_secret_value() if enabled and token else None,
        service_name="lina-agent",
        data_dir=REPO_ROOT / "backend" / ".logfire",
        console=False,
        metrics=False,
        inspect_arguments=False,
        add_baggage_to_attributes=False,
    )


@contextmanager
def metadata_span(
    telemetry: logfire.Logfire, name: str, **attributes: Any
) -> Iterator[logfire.LogfireSpan]:
    span = telemetry.span(name, **attributes)
    span.__enter__()
    try:
        yield span
    except BaseException as error:
        span.set_attribute("error.type", type(error).__name__)
        span.set_level("error")
        raise
    finally:
        # Exception messages can include prompts, client records or provider response bodies.
        span.__exit__(None, None, None)
