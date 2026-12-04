"""Live tests: call the Anthropic API (cost money). Run with: uv run pytest -m live"""

import os
from datetime import date
from pathlib import Path

import pytest

from app.agent.escalation import EscalationStore
from app.agent.loop import LinaAgent
from app.config import get_settings
from app.retrieval.index import CorpusIndex, build_index

pytestmark = pytest.mark.live

if get_settings().anthropic_api_key is None and not os.environ.get("ANTHROPIC_API_KEY"):
    pytest.skip("ANTHROPIC_API_KEY ausente", allow_module_level=True)


@pytest.fixture(scope="module")
def agent(tmp_path_factory: pytest.TempPathFactory) -> LinaAgent:
    # Fresh data dir: answers cached by earlier runs must not replace the model here.
    settings = get_settings().model_copy(
        update={"data_dir": Path(tmp_path_factory.mktemp("data"))}
    )
    index: CorpusIndex = build_index(settings=settings)
    store = EscalationStore(settings.data_dir / "tickets.sqlite3")
    return LinaAgent(index, settings=settings, escalations=store)


def test_answers_with_verified_citation(agent: LinaAgent) -> None:
    result = agent.answer("Qual é o prazo de resposta a reclamações?", date(2026, 10, 28))

    assert result.answer.action == "answer", result.trace.errors
    assert any(c.chunk_id == "regulamento@2.0#5.2" for c in result.answer.citations)
    assert result.trace.errors == []


def test_abstains_on_missing_rule(agent: LinaAgent) -> None:
    result = agent.answer("Quanto vou pagar de imposto de renda?", date(2026, 10, 28))

    assert result.answer.action == "abstain_and_escalate"
    assert result.answer.ticket_id is not None


def test_prompt_cache_is_reused(agent: LinaAgent) -> None:
    agent.answer("Quanto custa emitir um extrato histórico avulso?", date(2026, 10, 28))
    second = agent.answer("Qual o horário de corte dos pedidos?", date(2026, 10, 28))

    assert second.trace.usage.cache_read_input_tokens > 0


def test_repeated_question_comes_from_the_response_cache(agent: LinaAgent) -> None:
    first = agent.answer("Qual é o prazo de resposta a reclamações?", date(2026, 10, 28))
    second = agent.answer("qual é o prazo de resposta a reclamações?", date(2026, 10, 28))

    assert first.answer.action == "answer"
    assert second.trace.cache_hit
    assert second.trace.usage.input_tokens == 0


def test_follow_up_uses_session_memory_and_cites_again(agent: LinaAgent) -> None:
    agent.answer(
        "Quanto custa emitir um extrato histórico avulso?", date(2026, 10, 28), session_id="live"
    )
    follow_up = agent.answer("E se eu pedir três?", date(2026, 10, 28), session_id="live")

    assert follow_up.trace.history_turns == 1
    assert follow_up.answer.action == "answer", follow_up.trace.errors
    assert any(c.doc_id == "taxas" and c.item == "1.1" for c in follow_up.answer.citations)
