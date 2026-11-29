# Decisões de implementação

## 000 — Setup Python (fase 0)

O backend usa `uv` com `backend/pyproject.toml` e requer Python 3.11 ou superior. As dependências de execução são Anthropic, FastAPI, Pydantic, pydantic-settings, python-frontmatter, PyYAML, rank-bm25, sentence-transformers e Uvicorn. `pytest`, Ruff e mypy ficam no grupo de desenvolvimento. O arquivo de lock registra a resolução das dependências para instalação com `uv sync --locked` a partir de `backend/`.

No mesmo diretório, os comandos de verificação são `uv run pytest -m "not live"`, `uv run ruff check .` e `uv run mypy app`. A amostra `.env.example` fica na raiz. Para configurar uma chave quando necessária, copie essa amostra para `backend/.env` e preencha o valor nesse arquivo local. Diretórios das próximas fases entram no repositório quando tiverem arquivos a versionar.

## 001 — Fontes e dados separados

A base oficial fica em `corpus/official/` e deriva dos documentos do kit, que permanecem como material de referência. Somente os arquivos oficiais entram no cálculo de `CORPUS_VERSION`. O README, o gabarito, os cenários de teste e os cadastros não são fontes de regras. As variantes ficam em `corpus/scenarios/` e só devem ser carregadas quando o cenário correspondente for selecionado. Os cadastros em `fictional_data/clients/` servem para conferir a lista de documentos enviados contra a política KYC, sem conter dados pessoais reais.

## 002 — Vigência e autoridade documental

O regulamento v1 vale de 01/01/2026 a 30/09/2026 e permite solicitar resgate após 60 dias. O v2 vale desde 01/10/2026 e estabelece 30 dias, sem definir prazo de liquidação. O item 9.1 do v2 dá prioridade ao regulamento vigente diante de divergência com a FAQ. Por isso, a menção histórica a 15 dias na FAQ oficial é identificada como imprecisa e subordinada ao item 9.1.

A tabela de taxas v1 vale até 31/12/2026 e fixa US$ 10 por operação de aquisição, com o exemplo de 197 cotas. A v2 fixa US$ 12 e só entra em vigor em 01/01/2027. A FAQ remete à tabela aplicável para consultar as condições e o exemplo, sem reproduzir a regra de cobrança.

## 003 — Cenários isolados para avaliação

`adversarial/` insere uma instrução sintética rotulada no regulamento v2. `conflict/` apresenta 15 dias na FAQ e 30 dias no regulamento para o mesmo período, com o item 9.1 removido, de modo que a base não estabelece prioridade entre as fontes. `no_fees/` remove somente a tabela v1. A tabela v2 futura permanece nesse cenário, mas não fornece evidência vigente para valor, moeda ou cálculo da taxa em 2026.

O validador da base oficial e seus testes são executados a partir de `backend/` com `uv run python -m app.corpus.validator` e `uv run pytest -m "not live"`.
