"""Tools the model can call. All read-only.

The reference date comes from the request and is injected here by the code: the model cannot
choose it, so neither a question nor a retrieved text can move the date to an older version.
"""

from __future__ import annotations

import ast
import json
import math
import operator
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from app.agent.errors import ToolFailure
from app.retrieval.hybrid import RetrievedPassage
from app.retrieval.index import CorpusIndex

MAX_SEARCH_RESULTS = 8
ITEM_NUMBER = re.compile(r"^\d+\.\d+$")

# Stable order and content: tools render first in the prompt and are part of the cached prefix.
TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "name": "search_passages",
        "description": (
            "Busca trechos (itens numerados) na base documental fictícia, já filtrados pela "
            "data de referência da pergunta. Devolve até 8 trechos com chunk_id, documento, "
            "versão, item, status de vigência e texto. Use termos que o documento "
            "provavelmente usa. include_history=true inclui versões antigas (superseded) e "
            "futuras (future) do mesmo item, só para explicar mudanças."
        ),
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Consulta em português."},
                "include_history": {
                    "type": "boolean",
                    "description": "true para incluir versões não vigentes, marcadas.",
                },
                "doc_id": {
                    "type": ["string", "null"],
                    "description": (
                        "Restringe a um documento: regulamento, taxas, kyc ou faq. "
                        "null para buscar em todos."
                    ),
                },
            },
            "required": ["query", "include_history", "doc_id"],
            "additionalProperties": False,
        },
    },
    {
        "name": "get_item",
        "description": (
            "Devolve o texto de um item exato (ex.: doc_id 'taxas', item '2.1') na versão "
            "vigente na data de referência, ou um erro se não houver versão vigente."
        ),
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "doc_id": {"type": "string", "description": "regulamento, taxas, kyc ou faq."},
                "item": {"type": "string", "description": "Número do item, ex.: 5.2"},
            },
            "required": ["doc_id", "item"],
            "additionalProperties": False,
        },
    },
    {
        "name": "list_effective_documents",
        "description": (
            "Lista os documentos e versões vigentes na data de referência, com os números "
            "dos itens de cada um."
        ),
        "strict": True,
        "input_schema": {
            "type": "object", "properties": {}, "required": [], "additionalProperties": False,
        },
    },
    {
        "name": "calculate",
        "description": (
            "Calcula uma expressão aritmética: + - * / // % ** e parênteses, e as funções "
            "floor, ceil, round, min e max. Use ponto como separador decimal e nenhum "
            "separador de milhar (ex.: floor((1980 - 10) / 10))."
        ),
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {"expression": {"type": "string"}},
            "required": ["expression"],
            "additionalProperties": False,
        },
    },
]


class ToolInputError(ValueError):
    """Invalid tool input; returned to the model as a tool_result with is_error=true."""


@dataclass
class ToolOutcome:
    content: str
    is_error: bool = False
    passages: list[RetrievedPassage] = field(default_factory=list)


def neutralize_tags(text: str) -> str:
    """Stop retrieved text from closing or opening our own delimiter tags."""
    return re.sub(r"</?\s*(retrieved_document|user_question|reference_date|guard_notice|"
                  r"conversation_history|previous_turn|previous_question|previous_answer)",
                  lambda match: match.group(0).replace("<", "‹"), text, flags=re.IGNORECASE)


def format_passage(passage: RetrievedPassage) -> str:
    attributes = (
        f'chunk_id="{passage.chunk_id}" doc_id="{passage.doc_id}" '
        f'version="{passage.version}" item="{passage.item}" status="{passage.status}"'
    )
    lines = [f"<retrieved_document {attributes}>", f"<header>{passage.header}</header>"]
    if passage.superseded_by and not passage.is_effective:
        lines.append(f"<superseded_by>{passage.superseded_by}</superseded_by>")
    lines += ["<text>", neutralize_tags(passage.text), "</text>", "</retrieved_document>"]
    return "\n".join(lines)


# --- safe arithmetic ------------------------------------------------------------------------

_BINARY: dict[type[ast.operator], Callable[[Any, Any], Any]] = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
    ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_UNARY: dict[type[ast.unaryop], Callable[[Any], Any]] = {
    ast.UAdd: operator.pos, ast.USub: operator.neg,
}
_FUNCTIONS: dict[str, Callable[..., Any]] = {
    "floor": math.floor, "ceil": math.ceil, "round": round, "min": min, "max": max,
}
MAX_EXPRESSION_LENGTH = 200
MAX_EXPONENT = 10


def safe_eval(expression: str) -> float | int:
    if len(expression) > MAX_EXPRESSION_LENGTH:
        raise ToolInputError("expressão longa demais")
    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError as error:
        raise ToolInputError(f"expressão inválida: {error.msg}") from error

    def evaluate(node: ast.AST) -> Any:
        if isinstance(node, ast.Expression):
            return evaluate(node.body)
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            return node.value
        if isinstance(node, ast.BinOp) and type(node.op) in _BINARY:
            left, right = evaluate(node.left), evaluate(node.right)
            if isinstance(node.op, ast.Pow) and abs(right) > MAX_EXPONENT:
                raise ToolInputError("expoente grande demais")
            return _BINARY[type(node.op)](left, right)
        if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY:
            return _UNARY[type(node.op)](evaluate(node.operand))
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id in _FUNCTIONS
            and not node.keywords
        ):
            return _FUNCTIONS[node.func.id](*(evaluate(arg) for arg in node.args))
        raise ToolInputError(f"elemento não permitido: {type(node).__name__}")

    try:
        result = evaluate(tree)
    except ZeroDivisionError as error:
        raise ToolInputError("divisão por zero") from error
    except TypeError as error:
        raise ToolInputError(f"uso inválido de função: {error}") from error
    except (OverflowError, ValueError) as error:
        raise ToolInputError("resultado fora do intervalo") from error
    if isinstance(result, float):
        return int(result) if result.is_integer() else round(result, 6)
    return result


# --- executor -------------------------------------------------------------------------------


class ToolExecutor:
    """Runs tool calls for one question, bound to its reference date."""

    def __init__(self, index: CorpusIndex, reference_date: date) -> None:
        self.index = index
        self.reference_date = reference_date
        self._doc_ids = {document.doc_id for document in index.documents}

    def execute(self, name: str, tool_input: dict[str, Any]) -> ToolOutcome:
        handlers: dict[str, Callable[[dict[str, Any]], ToolOutcome]] = {
            "search_passages": self._search_passages,
            "get_item": self._get_item,
            "list_effective_documents": self._list_effective_documents,
            "calculate": self._calculate,
        }
        handler = handlers.get(name)
        if handler is None:
            return ToolOutcome(f"Ferramenta desconhecida: {name}", is_error=True)
        try:
            return handler(tool_input)
        except ToolInputError as error:  # the model can fix its input: tell it
            return ToolOutcome(f"Erro: {error}", is_error=True)
        except Exception as error:  # index or code failure: fail closed (degraded mode)
            raise ToolFailure(name, error) from error

    def _require_str(self, tool_input: dict[str, Any], key: str) -> str:
        value = tool_input.get(key)
        if not isinstance(value, str) or not value.strip():
            raise ToolInputError(f"'{key}' deve ser um texto não vazio")
        return value.strip()

    def _check_doc_id(self, doc_id: str) -> None:
        if doc_id not in self._doc_ids:
            raise ToolInputError(
                f"doc_id '{doc_id}' inexistente; use um de: {', '.join(sorted(self._doc_ids))}"
            )

    def _search_passages(self, tool_input: dict[str, Any]) -> ToolOutcome:
        query = self._require_str(tool_input, "query")
        include_history = tool_input.get("include_history") is True
        doc_id = tool_input.get("doc_id")
        if doc_id is not None:
            if not isinstance(doc_id, str):
                raise ToolInputError("'doc_id' deve ser texto ou null")
            self._check_doc_id(doc_id)
        passages = self.index.search(
            query,
            self.reference_date,
            top_n=MAX_SEARCH_RESULTS,
            include_history=include_history,
            doc_id=doc_id,
        )
        if not passages:
            return ToolOutcome("Nenhum trecho encontrado para essa consulta.")
        return ToolOutcome("\n\n".join(format_passage(p) for p in passages), passages=passages)

    def _get_item(self, tool_input: dict[str, Any]) -> ToolOutcome:
        doc_id = self._require_str(tool_input, "doc_id")
        item = self._require_str(tool_input, "item")
        self._check_doc_id(doc_id)
        if not ITEM_NUMBER.match(item):
            raise ToolInputError("'item' deve ter o formato N.N, ex.: 5.2")
        passage = self.index.get_item(doc_id, item, self.reference_date)
        if passage is None:
            return ToolOutcome(
                f"Não há versão vigente de {doc_id} item {item} na data de referência.",
                is_error=True,
            )
        return ToolOutcome(format_passage(passage), passages=[passage])

    def _list_effective_documents(self, _: dict[str, Any]) -> ToolOutcome:
        documents = [
            # Only these fields: the summary also carries API-only ones that would change what
            # the model reads (and the cached conversation).
            document.model_dump(
                mode="json",
                include={"doc_id", "title", "version", "effective_from", "effective_until", "items"},
            )
            for document in self.index.list_effective_documents(self.reference_date)
        ]
        return ToolOutcome(json.dumps(documents, ensure_ascii=False))

    def _calculate(self, tool_input: dict[str, Any]) -> ToolOutcome:
        expression = self._require_str(tool_input, "expression")
        result = safe_eval(expression)
        return ToolOutcome(json.dumps({"expression": expression, "result": result}))
