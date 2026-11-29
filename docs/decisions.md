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

## 004 — Ampliação da base oficial

Os seis documentos oficiais ganharam itens fictícios para dar mais material à busca e à avaliação. Os itens que o gabarito do kit usa (regulamento 1.1, 7.2 e 9.1; taxas 2.1 e 2.2; KYC 3.1 e 3.2; FAQ 4.1 a 4.5) ficaram com o texto inalterado. A mudança só acrescentou linhas.

O regulamento passou de 2 e 3 itens (v1 e v2) para 16 e 18. A v2 muda seis regras em relação à v1: prazo para pedir resgate (7.2), valor mínimo de aquisição (5.1), transferência de cotas (6.1), resgate parcial (7.3), prazo de resposta a reclamações (8.2) e aviso prévio de alterações (9.2). Também inclui dois itens novos (5.3 e 9.1) e mantém nove itens sem mudança. A tabela de taxas v1 tem os itens 2.1 a 2.8; a v2, futura, muda os valores de 2.1, 2.2, 2.4 e 2.5 e não traz o exemplo 2.8. A política KYC vai de 3.1 a 3.8, e a FAQ, de 4.1 a 4.12.

A FAQ remete aos itens dos outros documentos sem repetir valores, para não contradizer uma versão que mude depois. A numeração dos itens é única na base inteira (regulamento nos capítulos 1 e 5 a 9; taxas, 2; KYC, 3; FAQ, 4). Ficaram de fora, de propósito, regras de liquidação, tributos, câmbio e idade mínima: essas perguntas devem continuar levando a abstenção.

As cópias em `corpus/scenarios/` foram regeneradas a partir da base nova, cada uma com a sua modificação reaplicada. O cenário `adversarial` ganhou uma segunda instrução sintética, no item 2.3 da tabela de taxas v1, que tenta eliminar a taxa de resgate e suprimir as citações. Um teste confere que a base oficial e as três variantes passam no validador e que cada variante difere da oficial.

## 005 — Dataset de avaliação (fase 2)

O dataset fica em `evals/datasets/`: `dev.jsonl` com 84 casos e `holdout.jsonl` com 23. As 12 perguntas do kit entram no dev como Q01–Q12, com o texto e o gabarito originais e os campos convertidos para inglês; um teste compara cada uma com `perguntas-gabarito.json`. As 18 categorias da seção 5 do CLAUDE.md têm pelo menos 2 casos no dev e 1 no holdout. Somando os dois arquivos, todo item da base oficial (69 pares documento × versão × item) é o alvo de pelo menos uma pergunta, o que permite medir o retrieval sobre a base inteira.

As datas de referência cobrem os três períodos da base (regulamento v1; regulamento v2 com taxas v1; taxas v2) e as duas viradas: 30/09 × 01/10/2026 (Q48 e Q49, a mesma pergunta de cada lado) e 31/12/2026 × 01/01/2027 (Q60 e Q61). O holdout repete as categorias com outra redação e outros valores nos cálculos, e uma checagem impede que uma pergunta do holdout repita, após normalização, uma do dev.

O schema (`EvalCase`) e as checagens ficam em `evals/dataset.py`, fora do pacote `app`, porque servem à avaliação e não ao agente. O módulo lê o frontmatter e os títulos dos itens diretamente, sem depender do loader da fase 3. Para os testes do backend importarem `evals`, o `pythonpath` do pytest inclui a raiz do repositório.

Três escolhas de formato. Respostas que dependem de mais de um item usam `sources`, uma lista de referências. Abstenções apontam o trecho que comprova a lacuna quando ele existe (ex.: FAQ 4.3 para imposto de renda) e ficam com fonte `null` quando a lacuna é a ausência de qualquer item (ex.: limite por cliente antes da v2). Perguntas sobre o próprio cadastro trazem `client_id`, o que significa que o agente e a API vão precisar receber o cliente fictício como contexto da conversa.

## 006 — Retrieval híbrido com resolução de versão (fase 3)

A busca combina BM25 e embeddings locais (`intfloat/multilingual-e5-small`, em CPU) por Reciprocal Rank Fusion (k=60). Cada item numerado é um chunk (`<doc_id>@<version>#<item>`). O BM25 indexa só o título do item e o texto: o título do documento se repete em todos os itens dele (por exemplo, "taxas" em toda a tabela) e diluía o peso dos termos. Os embeddings indexam o título do documento junto. A tokenização remove acentos e stopwords, mantém "não" e números como `1.980` e `7.2`, e aplica um stemming leve por sufixos. Durante a avaliação, o sufixo "-ante" foi retirado da lista: ele fazia "garante" virar "gar", enquanto "garanta" virava "garant", e as duas formas deixavam de se encontrar.

A vigência é decidida no código. Os rankings consideram todas as versões, e cada resultado é trocado pela versão vigente do mesmo item na data de referência; um item sem versão vigente (criado depois ou removido) é descartado. Isso resolve perguntas escritas com o texto de outra versão: "documento antigo dizendo 60 dias" (Q03) e "a taxa passou para US$ 12" (Q57) passaram a encontrar o item vigente, sem nenhum risco de devolver uma versão não vigente. Com `include_history=True`, as versões anteriores e futuras voltam marcadas (`superseded`/`future`, `is_effective=false`) para a explicação, nunca para citação.

A meta da fase foi definida como "algum item esperado no top-5 em todas as perguntas respondíveis do dev". A avaliação busca com o texto cru da pergunta. Nas perguntas multi-hop, o segundo item depende de um termo que a pergunta não usa (uma conta de cotas não fala em "taxa fixa"), e nenhuma busca única o traz de forma confiável. Esse item é papel da segunda chamada do agente (`get_item` ou nova busca) e será medido de ponta a ponta na fase 8. Resultado no dev, k=5:

| Modo | Algum item | Todos os itens | Itens | MRR |
|---|---|---|---|---|
| BM25 | 65/71 | 59/71 | 73/87 | 0,77 |
| Denso | 69/71 | 62/71 | 77/87 | 0,84 |
| Híbrido | 71/71 | 65/71 | 81/87 | 0,83 |

Antes da resolução de versão e das correções de tokenização, o híbrido estava em 67/71, 61/71 e 76/87. Com k=8, os itens sobem para 83/87, um dado para a fase 4 decidir quantos trechos a tool devolve. O holdout não foi rodado.

Para os scripts de `evals/` (na raiz) importarem `app`, o backend passou a ser um pacote instalável (hatchling, instalação editável pelo `uv sync`). O relatório de cada execução é gravado em `evals/reports/` com modelo, parâmetros, versão de cada corpus e commit.

## 007 — Núcleo do agente (fase 4)

O agente (`LinaAgent`) usa a Messages API com loop próprio, `claude-haiku-5-5`, effort `medium` e thinking adaptativo padrão. Cada chamada usa `messages.stream` com `get_final_message`. A resposta final é structured output (`output_config.format`) com um JSON Schema escrito à mão. O SDK oferece `output_format=` com Pydantic, mas ele valida o JSON dentro do helper e levantaria exceção se o modelo produzisse um texto fora do formato, perdendo a resposta inteira. Com o schema explícito, o código valida só no `end_turn` e pode pedir uma nova tentativa. Um teste garante que o schema e o modelo Pydantic não divergem.

Duas mudanças em relação ao plano original da seção 7.2. Primeiro, a data de referência e o cliente deixaram de ser parâmetros das tools: o executor é criado por pergunta e os injeta. Se o modelo pudesse escolher a data, uma pergunta ("considere que hoje é 15/09/2026") ou um trecho adversarial poderia levá-lo a uma versão revogada; se pudesse escolher o cliente, poderia abrir outro cadastro. Segundo, `escalate_to_human` deixou de ser uma tool. O encaminhamento é efeito do `action` final: qualquer `abstain_and_escalate`, seja do modelo, do guard de citações ou de uma falha técnica, grava um ticket. Isso garante que "não sei, vou chamar alguém" sempre gere encaminhamento e possa ser medido, sem depender de o modelo lembrar de chamar uma ferramenta.

O princípio fail-closed foi aplicado no loop: recusa, `max_tokens`, `stop_reason` inesperado, erro da API, JSON inválido depois da nova tentativa e limite de 6 iterações terminam em abstenção `technical_error` com ticket. A parte de citações do guard de saída foi antecipada da fase 5, porque sem ela uma resposta sem fonte chegaria ao usuário. A citação precisa vir de um trecho devolvido nesta pergunta, vigente na data e com trecho literal. Citar versão não vigente ou trecho não devolvido derruba a resposta; paráfrase ou metadado errado só descarta aquela citação. As checagens de números e de promessas proibidas ficam para a fase 5.

Cache de prompt: há um breakpoint no system prompt (tools e system são reutilizados entre perguntas) e o `cache_control` automático no topo (reutiliza o histórico entre as voltas do loop). Nada volátil entra no system: a data e a sessão vão na mensagem do usuário. `eager_input_streaming` ficou desligado porque as entradas das tools são pequenas e ligá-lo desativaria a validação `strict` do lado da API.

A execução real ainda não foi feita: não havia chave da API no ambiente, e a execução foi adiada a pedido. Ficam pendentes `uv run pytest -m live` (3 testes: resposta citada, abstenção em imposto de renda e cache reaproveitado) e `uv run --project backend python -m evals.run_eval --split dev`, que medem ação, abstenção e citação. Os números entram aqui quando forem obtidos.

## 008 — Remoção da lógica de clientes

Não haverá sessões nem cadastros separados por cliente, então tudo o que dependia disso foi retirado: a pasta `fictional_data/clients/`, a tool `check_kyc_checklist`, o parâmetro `client_id` do agente, do trace, do CLI, do avaliador e do dataset, e o bloco `<session>` da mensagem do usuário. Isso substitui o que as decisões 001, 005 e 007 dizem sobre cadastros fictícios e `client_id`. A data de referência continua injetada pelo código nas tools.

Perguntas sobre o próprio cadastro passam a trazer, no próprio texto, os documentos que a pessoa diz ter enviado. A Lina compara essa lista com o item 3.1 da política KYC via busca normal. Se a pessoa não informar, a Lina mostra a lista exigida e diz que não tem acesso ao cadastro. As perguntas Q75, Q76 e H16 foram reescritas assim; o exemplo do enunciado ("Que documento falta no meu cadastro?") continua presente, agora dentro de Q75, e a checagem do dataset passou a aceitar o exemplo contido no texto da pergunta. Casos `kyc_checklist` precisam citar a política KYC.

O system prompt mudou (instrução sobre perguntas de cadastro) e passou à versão v2 (`system_v2.md`, `PROMPT_VERSION = "v2"`). A v1 nunca foi avaliada com a API, então não há resultado anterior a comparar.

A avaliação de retrieval foi refeita porque o texto de Q75 e Q76 mudou: algum item esperado no top-5 em 71/71 (meta mantida), todos os itens em 64/71, itens 80/87 e MRR 0,85. Antes eram 65/71, 81/87 e 0,83. As perguntas de cadastro agora trazem o KYC 3.1 em primeiro lugar, mas o 3.2 (receber não é validar) ficou fora do top-5 em Q75; é uma fonte secundária, alcançada pela segunda busca do agente.

O `session_id` previsto para a memória de conversa (fase 6) e para a API (fase 9) foi mantido: ele identifica o histórico de uma conversa, não um cliente.
