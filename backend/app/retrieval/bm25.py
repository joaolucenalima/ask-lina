"""BM25 lexical index with Portuguese tokenization."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Sequence

from rank_bm25 import BM25Okapi  # type: ignore[import-untyped]

# Accent-free forms. "nao" is kept on purpose: it changes the meaning of a rule.
STOPWORDS = frozenset({
    "a", "o", "as", "os", "um", "uma", "uns", "umas", "de", "do", "da", "dos", "das",
    "em", "no", "na", "nos", "nas", "num", "numa", "por", "pelo", "pela", "pelos", "pelas",
    "para", "pra", "com", "sem", "e", "ou", "que", "se", "ao", "aos", "ser", "sao", "foi",
    "era", "como", "mais", "mas", "ja", "eu", "me", "meu", "minha", "meus", "minhas", "voce",
    "isso", "esse", "essa", "este", "esta", "isto", "aquele", "aquela", "qual", "quais",
    "quanto", "quanta", "quantos", "quantas", "quando", "onde", "ha", "tem", "ter", "sobre",
})

# Light suffix stripping, longest suffix first; keeps at least 3 characters of stem.
SUFFIXES = (
    "amentos", "imentos", "amento", "imento", "ancias", "encias", "ancia", "encia",
    "acoes", "icoes", "acao", "icao", "ais", "al",
    "ar", "er", "ir", "as", "es", "os", "is", "a", "e", "o", "s",
)
MIN_STEM = 3
TOKEN = re.compile(r"\d+(?:[.,]\d+)*|[a-z]+")


def _strip_accents(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def stem(token: str) -> str:
    # Adverbs: "imediatamente" -> "imediata" -> "imediat" (same stem as "imediata").
    if token.endswith("mente") and len(token) - len("mente") >= MIN_STEM:
        token = token[: -len("mente")]
    for suffix in SUFFIXES:
        if token.endswith(suffix) and len(token) - len(suffix) >= MIN_STEM:
            return token[: -len(suffix)]
    return token


def tokenize(text: str) -> list[str]:
    tokens = []
    for token in TOKEN.findall(_strip_accents(text)):
        if token[0].isdigit():
            tokens.append(token)
        elif token not in STOPWORDS:
            tokens.append(stem(token))
    return tokens


class BM25Index:
    def __init__(self, texts: Sequence[str]) -> None:
        self._bm25 = BM25Okapi([tokenize(text) for text in texts])

    def scores(self, query: str) -> list[float]:
        tokens = tokenize(query)
        if not tokens:
            return [0.0] * self._bm25.corpus_size
        return [float(score) for score in self._bm25.get_scores(tokens)]
