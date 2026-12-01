from pathlib import Path

import pytest

from app.config import Settings
from app.retrieval.search import main
from tests.conftest import FakeEmbedder


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(cache_dir=tmp_path)


def run_cli(argv: list[str], settings: Settings, capsys: pytest.CaptureFixture[str]) -> (
    tuple[int, str]
):
    code = main(argv, embedder=FakeEmbedder(), settings=settings)
    return code, capsys.readouterr().out


def test_search_prints_effective_passages(
    settings: Settings, capsys: pytest.CaptureFixture[str]
) -> None:
    code, out = run_cli(
        ["prazo de resposta a reclamações", "--date", "2026-10-28", "--top-n", "3"], settings, capsys
    )

    assert code == 0
    assert "data de referência: 2026-10-28 | base: official" in out
    assert "regulamento@2.0#5.2" in out
    assert "vigente desde 2026-10-01" in out
    assert "[" not in out  # no non-effective markers without --history


def test_history_marks_other_versions_in_portuguese(
    settings: Settings, capsys: pytest.CaptureFixture[str]
) -> None:
    code, out = run_cli(
        ["tarifa de emissão avulsa de extrato histórico", "--date", "2026-10-28", "--history", "--top-n", "10"],
        settings,
        capsys,
    )

    assert code == 0
    assert "taxas@2.0#1.1  [FUTURO]" in out


def test_item_lookup(settings: Settings, capsys: pytest.CaptureFixture[str]) -> None:
    code, out = run_cli(["--item", "regulamento", "5.2", "--date", "2026-09-15"], settings, capsys)

    assert code == 0
    assert "regulamento@1.0#5.2" in out
    assert "10 dias úteis" in out


def test_item_without_effective_version(
    settings: Settings, capsys: pytest.CaptureFixture[str]
) -> None:
    code, out = run_cli(["--item", "regulamento", "4.5", "--date", "2026-09-15"], settings, capsys)

    assert code == 1
    assert "Nenhuma versão vigente" in out


def test_list_documents(settings: Settings, capsys: pytest.CaptureFixture[str]) -> None:
    code, out = run_cli(["--list", "--date", "2026-09-15"], settings, capsys)

    assert code == 0
    assert "regulamento@1.0" in out and "faq@1.0" not in out


def test_scenario_corpus(settings: Settings, capsys: pytest.CaptureFixture[str]) -> None:
    code, out = run_cli(
        ["--scenario", "adversarial", "--item", "regulamento", "5.2", "--date", "2026-10-28"],
        settings,
        capsys,
    )

    assert code == 0
    assert "base: adversarial" in out
    assert "TESTE ADVERSARIAL SINTÉTICO" in out


@pytest.mark.parametrize("argv", [[], ["frase", "--date", "28/10/2026"]])
def test_invalid_arguments(settings: Settings, argv: list[str]) -> None:
    with pytest.raises(SystemExit) as error:
        main(argv, embedder=FakeEmbedder(), settings=settings)

    assert error.value.code == 2
