import json
from pathlib import Path
from unittest.mock import Mock

import anthropic
import httpx2 as httpx
import logfire
import pytest
from logfire.testing import TestExporter as SpanExporter
from opentelemetry.sdk.trace import ReadableSpan
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from pydantic import SecretStr

from app import cli, observability
from app.agent.loop import LinaAgent
from app.config import REPO_ROOT, Settings
from app.retrieval.index import build_index
from evals import run_eval
from evals.dataset import EvalCase
from tests.conftest import FakeEmbedder
from tests.test_agent_loop import CITATION_72, SEARCH_72, TODAY, FakeClient, final


def completed_spans(exporter: SpanExporter) -> list[ReadableSpan]:
    return [
        span for span in exporter.exported_spans
        if span.attributes["logfire.span_type"] == "span"
    ]


@pytest.fixture
def telemetry(tmp_path: Path) -> tuple[logfire.Logfire, SpanExporter]:
    exporter = SpanExporter()
    instance = logfire.configure(
        local=True,
        send_to_logfire=False,
        data_dir=tmp_path / "logfire",
        console=False,
        metrics=False,
        inspect_arguments=False,
        add_baggage_to_attributes=False,
        additional_span_processors=[SimpleSpanProcessor(exporter)],
    )
    return instance, exporter


@pytest.fixture
def agent(tmp_path: Path, telemetry: tuple[logfire.Logfire, SpanExporter]) -> LinaAgent:
    settings = Settings(_env_file=None, cache_dir=tmp_path, data_dir=tmp_path)
    index = build_index(settings.corpus_dir, FakeEmbedder(), settings)
    return LinaAgent(
        index, settings=settings, telemetry=telemetry[0],
        client=FakeClient([SEARCH_72, final(citations=[CITATION_72])]),
    )


def test_agent_spans_include_usage_guard_and_trace_id(
    agent: LinaAgent, telemetry: tuple[logfire.Logfire, SpanExporter]
) -> None:
    result = agent.answer("private-question-sentinel", TODAY, "private-client-sentinel")
    spans = completed_spans(telemetry[1])
    root = next(span for span in spans if span.name == "lina.answer")
    model = [span for span in spans if span.name == "lina.model"]
    guard = next(span for span in spans if span.name == "lina.guard")

    assert result.answer.action == "answer"
    assert root.attributes["trace_id"] == result.trace.trace_id
    assert root.attributes["input_tokens"] == 200
    assert root.attributes["cache_read_input_tokens"] == 0
    assert guard.attributes["valid_citations"] == 1
    assert len(model) == 2
    assert {span.name for span in spans} == {
        "lina.answer", "lina.model", "lina.tool", "lina.guard",
    }
    assert all(span.parent == root.context for span in spans if span is not root)
    exported = json.dumps(telemetry[1].exported_spans_as_dict())
    for value in ("private-question-sentinel", "private-client-sentinel", "Resposta da Lina."):
        assert value not in exported


def test_api_error_keeps_escalation_and_exports_only_error_metadata(
    agent: LinaAgent, telemetry: tuple[logfire.Logfire, SpanExporter]
) -> None:
    response = httpx.Response(429, request=httpx.Request("POST", "https://example.test"))
    agent.client = FakeClient([
        anthropic.RateLimitError("private-error-sentinel", response=response, body=None)
    ])
    result = agent.answer("question", TODAY)
    model = next(span for span in completed_spans(telemetry[1]) if span.name == "lina.model")

    assert result.answer.action == "abstain_and_escalate"
    assert result.answer.ticket_id
    assert model.attributes["error.type"] == "RateLimitError"
    assert model.attributes["http.response.status_code"] == 429
    assert "private-error-sentinel" not in json.dumps(telemetry[1].exported_spans_as_dict())


def test_unexpected_error_propagates_without_exporting_message(
    agent: LinaAgent, telemetry: tuple[logfire.Logfire, SpanExporter],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    error = RuntimeError("private-unexpected-sentinel")
    monkeypatch.setattr(agent, "_finalize", Mock(side_effect=error))

    with pytest.raises(RuntimeError) as caught:
        agent.answer("question", TODAY)

    assert caught.value is error
    spans = completed_spans(telemetry[1])
    for name in ("lina.answer", "lina.guard"):
        span = next(span for span in spans if span.name == name)
        assert span.attributes["error.type"] == "RuntimeError"
        assert not span.events
    assert "private-unexpected-sentinel" not in json.dumps(telemetry[1].exported_spans_as_dict())


@pytest.mark.parametrize("enabled", [False, True])
def test_export_requires_activation(enabled: bool, monkeypatch: pytest.MonkeyPatch) -> None:
    configure = Mock()
    monkeypatch.setattr(observability.logfire, "configure", configure)
    observability.get_telemetry.cache_clear()

    token = SecretStr("test-token")
    instance = observability.get_telemetry(enabled, token)
    assert observability.get_telemetry(enabled, token) is instance
    configure.assert_called_once()
    options = configure.call_args.kwargs
    assert options["send_to_logfire"] == ("if-token-present" if enabled else False)
    assert options["token"] == ("test-token" if enabled else None)
    assert options["data_dir"] == REPO_ROOT / "backend" / ".logfire"
    assert options["console"] is False
    assert options["add_baggage_to_attributes"] is False
    observability.get_telemetry.cache_clear()


def test_settings_load_backend_env_from_root_and_backend(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert Settings.model_config["env_file"] == (REPO_ROOT / "backend" / ".env", ".env")
    backend = tmp_path / "backend"
    backend.mkdir()
    env_file = backend / ".env"
    env_file.write_text("LINA_LOGFIRE_ENABLED=true\nLOGFIRE_TOKEN=backend-token\n")
    monkeypatch.setitem(Settings.model_config, "env_file", (env_file, ".env"))
    monkeypatch.delenv("LINA_LOGFIRE_ENABLED", raising=False)
    monkeypatch.delenv("LOGFIRE_TOKEN", raising=False)

    for cwd in (tmp_path, backend):
        monkeypatch.chdir(cwd)
        settings = Settings()
        assert settings.logfire_enabled
        assert settings.logfire_token.get_secret_value() == "backend-token"

    monkeypatch.chdir(tmp_path)
    (tmp_path / ".env").write_text("LOGFIRE_TOKEN=root-token\n")
    assert Settings().logfire_token.get_secret_value() == "root-token"
    monkeypatch.setenv("LOGFIRE_TOKEN", "environment-token")
    assert Settings().logfire_token.get_secret_value() == "environment-token"


def test_cli_json_and_flush(
    agent: LinaAgent, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setattr(cli, "get_settings", lambda: agent.settings)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setattr(cli, "build_index", lambda _: agent.index)
    monkeypatch.setattr(cli, "LinaAgent", lambda *args, **kwargs: agent)
    flush = Mock(wraps=agent.telemetry.force_flush)
    monkeypatch.setattr(agent.telemetry, "force_flush", flush)

    assert cli.main(["question", "--date", TODAY.isoformat(), "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["answer"]["action"] == "answer"
    flush.assert_called_once()


def test_concurrent_eval_keeps_each_case_in_its_trace(
    agent: LinaAgent, telemetry: tuple[logfire.Logfire, SpanExporter],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(run_eval, "get_settings", lambda: agent.settings)
    monkeypatch.setattr(run_eval, "get_telemetry", lambda *args: telemetry[0])
    monkeypatch.setattr(run_eval, "E5Embedder", lambda _: FakeEmbedder())
    monkeypatch.setattr(run_eval, "build_index", lambda *args, **kwargs: agent.index)
    monkeypatch.setattr(run_eval, "create_client", lambda _: FakeClient([
        final(action="abstain_and_escalate"), final(action="abstain_and_escalate"),
    ]))
    cases = [
        EvalCase(
            id=f"case-{i}", split="dev", category="out_of_scope", reference_date=TODAY,
            question=f"private-eval-{i}", action="abstain_and_escalate", expected="abstain",
        )
        for i in range(2)
    ]
    outcomes = run_eval.run(cases, workers=2)
    spans = completed_spans(telemetry[1])
    case_spans = [span for span in spans if span.name == "lina.eval.case"]
    answer_spans = [span for span in spans if span.name == "lina.answer"]

    assert len(outcomes) == len(case_spans) == 2
    assert len({span.context.trace_id for span in case_spans}) == 2
    for case_span in case_spans:
        answer_span = next(span for span in answer_spans if span.parent == case_span.context)
        assert answer_span.attributes["trace_id"] == case_span.attributes["trace_id"]
        assert case_span.attributes["action_ok"]
    assert "private-eval" not in json.dumps(telemetry[1].exported_spans_as_dict())
