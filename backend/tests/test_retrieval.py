from datetime import date
from pathlib import Path

import pytest

from app.config import Settings, get_settings
from app.corpus.chunker import build_chunks
from app.corpus.loader import load_corpus
from app.corpus.models import Chunk
from app.retrieval.bm25 import stem, tokenize
from app.retrieval.hybrid import reciprocal_rank_fusion
from app.retrieval.index import CorpusIndex, build_index
from app.retrieval.validity import is_effective, status_at
from tests.conftest import FakeEmbedder

OFFICIAL = get_settings().corpus_dir
BEFORE_V2 = date(2026, 9, 15)
TODAY = date(2026, 10, 28)
IN_2027 = date(2027, 1, 15)


@pytest.fixture(scope="module")
def index(tmp_path_factory: pytest.TempPathFactory) -> CorpusIndex:
    cache_dir = tmp_path_factory.mktemp("cache")
    return build_index(OFFICIAL, FakeEmbedder(), Settings(cache_dir=cache_dir))


@pytest.fixture(scope="module")
def chunks() -> dict[str, Chunk]:
    documents, _ = load_corpus(OFFICIAL)
    return {chunk.chunk_id: chunk for chunk in build_chunks(documents)}


# --- validity -------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("chunk_id", "day", "status"),
    [
        ("regulamento@1.0#5.2", date(2026, 9, 30), "effective"),
        ("regulamento@1.0#5.2", date(2026, 10, 1), "superseded"),
        ("regulamento@2.0#5.2", date(2026, 9, 30), "future"),
        ("regulamento@2.0#5.2", date(2026, 10, 1), "effective"),
        ("taxas@1.0#1.1", date(2026, 12, 31), "effective"),
        ("taxas@2.0#1.1", date(2026, 12, 31), "future"),
        ("taxas@2.0#1.1", date(2027, 1, 1), "effective"),
        ("faq@1.0#1.1", BEFORE_V2, "future"),
    ],
)
def test_status_at_boundaries(
    chunks: dict[str, Chunk], chunk_id: str, day: date, status: str
) -> None:
    assert status_at(chunks[chunk_id], day) == status
    assert is_effective(chunks[chunk_id], day) == (status == "effective")


# --- tokenization ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "words",
    [
        ("protocolo", "protocolos"),
        ("solicitação", "solicitações"),
        ("taxa", "taxas"),
        ("transferir", "transferência"),
        ("cancelar", "cancelamento"),
        ("garante", "garanta"),
        ("imediata", "imediatamente"),
        ("dia", "dias"),
    ],
)
def test_related_words_share_a_stem(words: tuple[str, ...]) -> None:
    assert len({tokenize(word)[0] for word in words}) == 1


def test_tokenize_keeps_negation_and_numbers() -> None:
    assert tokenize("Não é permitido: R$ 1.980, item 5.2") == [
        "nao", "permitid", "r", "1.980", "item", "5.2",
    ]


def test_comprovante_and_compro_stay_distinct() -> None:
    assert stem("comprovante") != stem("compro")


# --- fusion ---------------------------------------------------------------------------------


def test_reciprocal_rank_fusion() -> None:
    scores = reciprocal_rank_fusion([[1, 2, 3], [3, 1]], k=60)

    assert scores[1] == pytest.approx(1 / 61 + 1 / 62)
    assert scores[3] == pytest.approx(1 / 63 + 1 / 61)
    assert scores[2] == pytest.approx(1 / 62)
    assert max(scores, key=lambda key: scores[key]) == 1


# --- search ---------------------------------------------------------------------------------


@pytest.mark.parametrize("mode", ["hybrid", "bm25", "dense"])
def test_search_returns_only_effective_items_by_default(index: CorpusIndex, mode: str) -> None:
    for day in (BEFORE_V2, TODAY, IN_2027):
        results = index.search("prazo de resposta a reclamações", day, top_n=10, mode=mode)  # type: ignore[arg-type]
        assert results
        assert all(result.is_effective and result.status == "effective" for result in results)


def test_search_finds_redemption_deadline_of_the_right_version(index: CorpusIndex) -> None:
    before = [r.chunk_id for r in index.search("prazo de resposta a reclamações", BEFORE_V2)]
    after = [r.chunk_id for r in index.search("prazo de resposta a reclamações", TODAY)]

    assert "regulamento@1.0#5.2" in before
    assert "regulamento@2.0#5.2" in after


def test_wording_of_other_version_resolves_to_effective_item(index: CorpusIndex) -> None:
    results = index.search("tarifa de R$ 22 por emissão avulsa de extrato histórico", TODAY, top_n=3, mode="bm25")
    ids = [result.chunk_id for result in results]

    assert "taxas@1.0#1.1" in ids
    assert not any(chunk_id.startswith("taxas@2.0") for chunk_id in ids)


def test_item_without_effective_version_is_dropped(index: CorpusIndex) -> None:
    before = index.search("dupla aprovação de instrução excepcional", BEFORE_V2, top_n=20)
    after = index.search("dupla aprovação de instrução excepcional", TODAY, top_n=3)

    assert all(result.item != "4.5" for result in before)
    assert after[0].chunk_id == "regulamento@2.0#4.5"


def test_include_history_returns_flagged_versions(index: CorpusIndex) -> None:
    results = index.search(
        "prazo de resposta a reclamações", TODAY, top_n=20, include_history=True, doc_id="regulamento"
    )
    by_id = {result.chunk_id: result for result in results}

    assert by_id["regulamento@1.0#5.2"].status == "superseded"
    assert by_id["regulamento@1.0#5.2"].superseded_by == "regulamento@2.0"
    assert by_id["regulamento@2.0#5.2"].status == "effective"


def test_include_history_flags_future_versions(index: CorpusIndex) -> None:
    results = index.search("tarifa de emissão avulsa de extrato histórico", TODAY, top_n=20, include_history=True)
    future = [result for result in results if result.chunk_id == "taxas@2.0#1.1"]

    assert future and future[0].status == "future" and not future[0].is_effective


def test_doc_id_filter_and_top_n(index: CorpusIndex) -> None:
    results = index.search("documentos do cadastro", TODAY, top_n=3, doc_id="kyc")

    assert len(results) == 3
    assert {result.doc_id for result in results} == {"kyc"}


def test_results_carry_header_and_score(index: CorpusIndex) -> None:
    result = index.search("tarifa de emissão avulsa de extrato histórico", TODAY, top_n=1)[0]

    assert result.header.startswith(result.doc_title)
    assert result.score is not None and result.score > 0


# --- exact lookup and listing ---------------------------------------------------------------


def test_get_item_returns_effective_version(index: CorpusIndex) -> None:
    before = index.get_item("regulamento", "5.2", BEFORE_V2)
    after = index.get_item("regulamento", "5.2", TODAY)

    assert before is not None and before.version == "1.0" and "10 dias úteis" in before.text
    assert after is not None and after.version == "2.0" and "cinco dias úteis" in after.text


@pytest.mark.parametrize(
    ("doc_id", "item", "day"),
    [
        ("regulamento", "4.5", BEFORE_V2),  # added in v2
        ("taxas", "5.2", IN_2027),  # removed in v2
        ("faq", "1.1", BEFORE_V2),  # FAQ not in force yet
        ("regulamento", "9.9", TODAY),  # never existed
    ],
)
def test_get_item_without_effective_version(
    index: CorpusIndex, doc_id: str, item: str, day: date
) -> None:
    assert index.get_item(doc_id, item, day) is None


def test_list_effective_documents(index: CorpusIndex) -> None:
    def refs(day: date) -> set[str]:
        return {f"{d.doc_id}@{d.version}" for d in index.list_effective_documents(day)}

    assert refs(BEFORE_V2) == {"regulamento@1.0", "taxas@1.0", "kyc@1.0"}
    assert refs(TODAY) == {"regulamento@2.0", "taxas@1.0", "kyc@1.0", "faq@1.0"}
    assert refs(IN_2027) == {"regulamento@2.0", "taxas@2.0", "kyc@1.0", "faq@1.0"}


def test_has_item(index: CorpusIndex) -> None:
    assert index.has_item("taxas", "1.0", "5.2")
    assert not index.has_item("taxas", "2.0", "5.2")


# --- embedding cache ------------------------------------------------------------------------


def test_passage_vectors_are_cached_on_disk(tmp_path: Path) -> None:
    first, second = FakeEmbedder(), FakeEmbedder()
    settings = Settings(cache_dir=tmp_path)

    build_index(OFFICIAL, first, settings)
    build_index(OFFICIAL, second, settings)

    assert first.passage_calls == 1
    assert second.passage_calls == 0
    assert len(list((tmp_path / "embeddings").glob("*.npy"))) == 1


def test_scenario_corpus_gets_its_own_cache_entry(tmp_path: Path) -> None:
    embedder = FakeEmbedder()
    settings = Settings(cache_dir=tmp_path)

    build_index(OFFICIAL, embedder, settings)
    build_index(get_settings().scenarios_dir / "adversarial", embedder, settings)

    assert embedder.passage_calls == 2


@pytest.mark.parametrize(
    ("query", "chunk_id", "evidence"),
    [
        (
            "tarifa de atendimento assistido sem autorização do cliente",
            "taxas@1.0#2.2",
            "estorna a tarifa assistida quando a autorização não puder ser comprovada",
        ),
        (
            "reclassificação de solicitações mantém protocolo e prazo",
            "regulamento@2.0#5.3",
            "mantém a data de registro e, para reclamações, o prazo de resposta original",
        ),
        (
            "comprovante enviado ao protocolo incorreto",
            "kyc@1.0#5.2",
            "solicita o reenvio pelo protocolo cadastral correto",
        ),
    ],
)
def test_retrieves_new_operational_rules(
    index: CorpusIndex, query: str, chunk_id: str, evidence: str
) -> None:
    passages = index.search(query, TODAY, top_n=5, mode="bm25")
    matching = [passage for passage in passages if passage.chunk_id == chunk_id]

    assert matching and evidence in matching[0].text
