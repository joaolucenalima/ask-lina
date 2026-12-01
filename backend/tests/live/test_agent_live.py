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
    index: CorpusIndex = build_index()
    store = EscalationStore(Path(tmp_path_factory.mktemp("data")) / "tickets.sqlite3")
    return LinaAgent(index, escalations=store)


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
