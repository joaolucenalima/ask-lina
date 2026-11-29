"""Validate the official document corpus and calculate its version."""

from __future__ import annotations

import hashlib
import re
from datetime import date, datetime
from itertools import pairwise
from pathlib import Path
from typing import Literal, overload

import yaml

OFFICIAL_CORPUS = Path(__file__).resolve().parents[3] / "corpus" / "official"
ITEM_HEADING = re.compile(r"^## [0-9]+\.[0-9]+[ \t]+[^ \t\r\n][^\r\n]*\r?$", re.MULTILINE)
FRONTMATTER = re.compile(r"\A---\r?\n(.*?)\r?\n---\r?\n", re.DOTALL)


class CorpusValidationError(ValueError):
    """An official corpus document is invalid."""


def _required_text(metadata: dict, field: str, path: Path) -> str:
    value = metadata.get(field)
    if not isinstance(value, str) or not value.strip():
        raise CorpusValidationError(f"{path.name}: campo '{field}' ausente ou inválido")

    return value.strip()


@overload
def _required_date(
    metadata: dict, field: str, path: Path, *, optional: Literal[False] = False
) -> date: ...


@overload
def _required_date(
    metadata: dict, field: str, path: Path, *, optional: Literal[True]
) -> date | None: ...


def _required_date(
    metadata: dict, field: str, path: Path, *, optional: bool = False
) -> date | None:
    if field not in metadata:
        raise CorpusValidationError(f"{path.name}: campo '{field}' ausente")

    value = metadata[field]
    if value is None and optional:
        return None

    if isinstance(value, date) and not isinstance(value, datetime):
        return value

    if isinstance(value, str):
        try:
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                return date.fromisoformat(value)
        except ValueError:
            pass

    raise CorpusValidationError(f"{path.name}: campo '{field}' deve ser uma data ISO válida")


def _read_document(path: Path, raw_content: bytes) -> tuple[str, date, date | None]:
    try:
        content = raw_content.decode("utf-8")
    except UnicodeError as error:
        raise CorpusValidationError(f"{path.name}: arquivo não está em UTF-8: {error}") from error

    match = FRONTMATTER.match(content)
    if match is None:
        raise CorpusValidationError(f"{path.name}: frontmatter YAML ausente ou inválido")

    try:
        metadata = yaml.safe_load(match.group(1))
    except (yaml.YAMLError, ValueError) as error:
        raise CorpusValidationError(f"{path.name}: frontmatter YAML inválido: {error}") from error

    if not isinstance(metadata, dict):
        raise CorpusValidationError(f"{path.name}: frontmatter deve ser um mapa YAML")

    doc_id = _required_text(metadata, "doc_id", path)
    title = _required_text(metadata, "title", path)
    _required_text(metadata, "version", path)
    start = _required_date(metadata, "effective_from", path)
    end = _required_date(metadata, "effective_until", path, optional=True)

    replaces = metadata.get("supersedes")
    if "supersedes" not in metadata or (replaces is not None and not isinstance(replaces, str)):
        raise CorpusValidationError(f"{path.name}: campo 'supersedes' ausente ou inválido")

    if metadata.get("fictional") is not True or "FICTÍCIO" not in title:
        raise CorpusValidationError(f"{path.name}: marcação FICTÍCIO ausente")

    if not ITEM_HEADING.search(content[match.end() :]):
        raise CorpusValidationError(f"{path.name}: nenhum item numerado encontrado")

    if end is not None and end < start:
        raise CorpusValidationError(f"{path.name}: fim de vigência anterior ao início")

    return doc_id, start, end


def validate_corpus(corpus_dir: Path = OFFICIAL_CORPUS) -> str:
    """Validate official Markdown documents and return their stable SHA-256 digest."""
    if not corpus_dir.is_dir():
        raise CorpusValidationError(f"pasta oficial inexistente: {corpus_dir}")

    paths = sorted(corpus_dir.glob("*.md"), key=lambda path: path.name)
    if not paths:
        raise CorpusValidationError(f"nenhum documento Markdown em {corpus_dir}")

    intervals: dict[str, list[tuple[date, date | None, str]]] = {}
    digest = hashlib.sha256()

    for path in paths:
        try:
            content = path.read_bytes()
        except OSError as error:
            raise CorpusValidationError(f"{path.name}: falha de leitura: {error}") from error

        doc_id, start, end = _read_document(path, content)
        intervals.setdefault(doc_id, []).append((start, end, path.name))

        name = path.name.encode("utf-8")
        digest.update(len(name).to_bytes(8, "big"))
        digest.update(name)
        digest.update(len(content).to_bytes(8, "big"))
        digest.update(content)

    for doc_id, versions in intervals.items():
        versions.sort(key=lambda entry: entry[0])

        for earlier, later in pairwise(versions):
            if earlier[1] is None or later[0] <= earlier[1]:
                raise CorpusValidationError(
                    f"{doc_id}: vigências sobrepostas em {earlier[2]} e {later[2]}"
                )

    return digest.hexdigest()


def main() -> int:
    try:
        corpus_version = validate_corpus()
    except CorpusValidationError as error:
        print(f"Erro na base oficial: {error}")
        return 1

    print(f"CORPUS_VERSION={corpus_version}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
