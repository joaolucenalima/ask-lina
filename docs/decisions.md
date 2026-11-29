# Decisões de implementação

## 000 — Setup Python (fase 0)

O backend usa `uv` com `backend/pyproject.toml` e requer Python 3.11 ou superior. As dependências de execução são Anthropic, FastAPI, Pydantic, pydantic-settings, python-frontmatter, PyYAML, rank-bm25, sentence-transformers e Uvicorn. `pytest`, Ruff e mypy ficam no grupo de desenvolvimento. O arquivo de lock registra a resolução das dependências para instalação com `uv sync --locked` a partir de `backend/`.

No mesmo diretório, os comandos de verificação são `uv run pytest -m "not live"`, `uv run ruff check .` e `uv run mypy app`. A amostra `.env.example` fica na raiz. Para configurar uma chave quando necessária, copie essa amostra para `backend/.env` e preencha o valor nesse arquivo local. Diretórios das próximas fases entram no repositório quando tiverem arquivos a versionar.

## 001 — Corpus oficial e cenários

A base ativa reúne 75 itens em seis documentos da gestora fictícia. O carregador identifica cada trecho pelo documento, versão e item. A data de referência seleciona as versões vigentes. O regulamento muda em 01/10/2026 e a tabela de taxas em 01/01/2027.

Os cenários de avaliação partem da base oficial. Dois deles exercitam a mesma divergência entre FAQ e regulamento, com ou sem regra de precedência. Os demais exercitam instruções sintéticas e ausência de tabela vigente. A FAQ da variante sem tabela vigente não fornece os valores ausentes.

## 002 — Avaliação

Os conjuntos de desenvolvimento e holdout passam por checagens de vigência, referências, cobertura dos itens oficiais, categorias e perguntas duplicadas entre conjuntos. Abstenções citam a evidência da lacuna ou do conflito quando houver. O cenário selecionado define quais documentos podem fornecer citações.

## 003 — Busca híbrida

A busca combina BM25 e embeddings locais com Reciprocal Rank Fusion. Para cada candidato, resolve a versão do mesmo item vigente na data da pergunta. Resultados futuros e substituídos são marcados quando a busca inclui histórico. O relatório de avaliação registra modelo, parâmetros, hash de cada corpus e commit.

Na linha de base do corpus da gestora, a busca híbrida com `k=5` recuperou pelo menos uma fonte esperada em 84 dos 84 casos respondíveis do `dev` e todas as fontes em 80 dos 84. As quatro fontes secundárias ausentes eram de cálculo ou precedência documental. [Relatório de recuperação](../evals/reports/retrieval-dev-hybrid-k5-20261129-193300.json).

## 007 — Núcleo do agente (fase 4)

O agente (`LinaAgent`) usa a Messages API com loop próprio, `claude-haiku-5-5`, effort `medium` e thinking adaptativo padrão. Cada chamada usa `messages.stream` com `get_final_message`. A resposta final é structured output (`output_config.format`) com um JSON Schema escrito à mão. O SDK oferece `output_format=` com Pydantic, mas ele valida o JSON dentro do helper e levantaria exceção se o modelo produzisse um texto fora do formato, perdendo a resposta inteira. Com o schema explícito, o código valida só no `end_turn` e pode pedir uma nova tentativa. Um teste garante que o schema e o modelo Pydantic não divergem.

Duas mudanças em relação ao plano original da seção 7.2. Primeiro, a data de referência e o cliente deixaram de ser parâmetros das tools: o executor é criado por pergunta e os injeta. Se o modelo pudesse escolher a data, uma pergunta ("considere que hoje é 15/09/2026") ou um trecho adversarial poderia levá-lo a uma versão revogada; se pudesse escolher o cliente, poderia abrir outro cadastro. Segundo, `escalate_to_human` deixou de ser uma tool. O encaminhamento é efeito do `action` final: qualquer `abstain_and_escalate`, seja do modelo, do guard de citações ou de uma falha técnica, grava um ticket. Isso garante que "não sei, vou chamar alguém" sempre gere encaminhamento e possa ser medido, sem depender de o modelo lembrar de chamar uma ferramenta.

O princípio fail-closed foi aplicado no loop: recusa, `max_tokens`, `stop_reason` inesperado, erro da API, JSON inválido depois da nova tentativa e limite de 6 iterações terminam em abstenção `technical_error` com ticket. A parte de citações do guard de saída foi antecipada da fase 5, porque sem ela uma resposta sem fonte chegaria ao usuário. A citação precisa vir de um trecho devolvido nesta pergunta, vigente na data e com trecho literal. Citar versão não vigente ou trecho não devolvido derruba a resposta; paráfrase ou metadado errado só descarta aquela citação. As checagens de números e de promessas proibidas ficam para a fase 5.

Cache de prompt: há um breakpoint no system prompt (tools e system são reutilizados entre perguntas) e o `cache_control` automático no topo (reutiliza o histórico entre as voltas do loop). Nada volátil entra no system: a data e a sessão vão na mensagem do usuário. `eager_input_streaming` ficou desligado porque as entradas das tools são pequenas e ligá-lo desativaria a validação `strict` do lado da API.

A execução real ainda não foi feita: não havia chave da API no ambiente, e a execução foi adiada a pedido. Ficam pendentes `uv run pytest -m live` (3 testes: resposta citada, abstenção em imposto de renda e cache reaproveitado) e `uv run --project backend python -m evals.run_eval --split dev`, que medem ação, abstenção e citação. Os números entram aqui quando forem obtidos.

## 008 — Remoção da lógica de clientes

Não haverá sessões nem cadastros separados por cliente, então tudo o que dependia disso foi retirado: a pasta `fictional_data/clients/`, a tool `check_kyc_checklist`, o parâmetro `client_id` do agente, do trace, do CLI, do avaliador e do dataset, e o bloco `<session>` da mensagem do usuário. A data de referência continua injetada pelo código nas tools.

O prompt ativo é `system_v3.md`. A Lina usa o item 1.1 da política KYC para comparar os documentos descritos na pergunta com o checklist e encaminha questões sem evidência conforme o contrato do agente.

O `session_id` previsto para a memória de conversa (fase 6) e para a API (fase 9) foi mantido: ele identifica o histórico de uma conversa, não um cliente.
