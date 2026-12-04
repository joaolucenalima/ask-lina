# Plano · Refatoração do design system da Lina para o novo estilo

## Contexto

A tela da conversa foi redesenhada por exploração na página temporária do Penpot (`Exploration · Identidade da conversa (temporary)`, quadros "A · Estilo referência" e "A2 · Encaminhamento como evento"). O objetivo era sair da cara de SaaS genérico / Claude Code, cujo principal sinal era o marfim. O resultado aprovado pela pessoa:

- **Fundo:** cinza `#E2E5EC` com gradiente radial leve, azul `#8FC3D4` (35%) à esquerda e lilás `#C9A6E3` (38%) à direita, subindo da base.
- **Balão do usuário:** petróleo `#2F768E` com texto branco (5,12:1). Raio de 20 px, com o canto superior direito em 0. Horário abaixo do balão.
- **Resposta da Lina:** balão em branco secundário `#F6F8FB` com sombra suave. Raio de 20 px, com o canto superior esquerdo em 0. A primeira linha é "Lina" em negrito. Não há avatar na mensagem nem selo de status. Horário abaixo do balão.
- **Fontes:** dentro do balão, título "FONTES" e lista com ícone de documento e nome do arquivo, sem trecho, sem separador e com margem inferior extra. **Ao clicar, abre um painel lateral com o documento inteiro.**
- **Encaminhamento:** vira um **evento da conversa**, uma pílula centralizada depois da resposta, com ícone em círculo lilás, "Encaminhado para a equipe" e "Ticket #…", e abaixo "Uma pessoa vai responder pelo canal digital". O card âmbar sai do encaminhamento.
- **Cor primária:** preto `#111418`, usado no botão de enviar. O petróleo fica no balão do usuário e no gradiente.
- **Cabeçalho:** sem fundo próprio e sem "Nova conversa". A data de referência fica numa pílula translúcida e o tema vira um botão de ícone.
- **Campo de pergunta:** pílula branca com sombra e botão de enviar redondo e preto. O espaço entre mensagens é de 20 px.
- **Proibido:** marfim, borda só à esquerda, selos de status, feedback, "Copiar" e "Limites da informação" na resposta.

Decisões desta rodada: **o tema escuro é derivado agora**, e **o nome do arquivo abre um painel lateral com o documento inteiro**.

Hoje os componentes do Penpot estão **vinculados a tokens** (Button, QuestionBubble, AnswerBlock, Alert, ChatHeader, TextField e Card usam `--color-*`, `--space-*` e `--radius-*`). Trocar os valores dos tokens propaga a cor automaticamente. A estrutura (balões, eventos, fontes) precisa ser editada componente a componente.

O processo segue o `craft-system` (modo *add or change*): **fundações primeiro, parada para aprovação, depois componentes**, cada um com a lista de telas afetadas antes de propagar.

## Etapa 1 · Fundações (parada para aprovação ao fim)

### 1.1 Paletas (`Lina/Global` e `frontend/tokens.css`)

Todas as escalas são recalibradas em OKLCH. As âncoras ficam com os valores exatos já aprovados.

| Paleta | Mudança | Âncoras |
|---|---|---|
| `neutral` 50–900 | Troca de quente para cinza frio levemente azulado. | 50 `#F6F8FB` (balão da Lina), 200 `#E2E5EC` (fundo), 900 `#111418` (primária) |
| `teal` 50–900 | Matiz levado para ≈195°, o do gradiente. | 300 `#8FC3D4` (gradiente), 700 `#2F768E` (balão do usuário) |
| `lilac` 50–900 (**nova**) | Cor do gradiente e do evento de encaminhamento. | 100 `#E9DDF6`, 300 `#C9A6E3`, 700 `#5E3F86` |
| `success`, `warning`, `error` | Ficam iguais. O warning segue para campo perto do limite e outros avisos; o error para falha técnica. | — |

A cor de apoio laranja continua fora da interface.

### 1.2 Tokens de função (Claro / Escuro)

Os nomes atuais ficam. Os novos estão marcados com ★.

| Token | Claro | Escuro (proposta, validar contraste) |
|---|---|---|
| `--color-canvas` | neutral-200 `#E2E5EC` | ≈ `#0E1216` |
| ★ `--gradient-canvas` | os dois radiais (azul 35%, lilás 38%) | os mesmos, a ~12% |
| `--color-surface` | branco: campo, pílulas | ≈ `#1A2027` |
| ★ `--color-bubble-assistant` | neutral-50 `#F6F8FB` | ≈ `#1F262E` |
| ★ `--color-bubble-user` / ★ `--color-on-bubble-user` | teal-700 / branco | teal-700 / branco |
| `--color-primary` / `-hover` / `-pressed` / `--color-on-primary` | neutral-900 / 800 / preto / branco | quase branco / … / neutral-900 |
| `--color-focus` | neutral-900 (≥ 3:1 sobre o fundo) | quase branco |
| `--color-text` / `-muted` / `-placeholder` | revisar para ≥ 4,5:1 sobre `#E2E5EC` (muted ≈ `#4F6469`, 4,96:1) e ≥ 4,5:1 sobre `#F6F8FB` | idem sobre o escuro |
| ★ `--color-event-icon` / ★ `--color-event-icon-bg` | lilac-700 / lilac-100 | lilac-300 / lilac-900 |
| ★ `--color-source-highlight` | teal-100: item citado no painel, com fundo e **sem borda lateral** | teal-900 |

- **Raios:** ★ `--radius-bubble` 1,25rem (20 px) e `--radius-full` nas pílulas. O canto "cauda" fica em 0 como regra de componente, sem token.
- **Sombras:** ★ `--shadow-bubble` (0 6 20, 8%) para balões e pílulas, mais `--shadow-float` e `--shadow-dialog` existentes. O novo estilo usa sombra suave em balões, e isso fica registrado como exceção à regra padrão do craft ("sombra só em flutuantes").
- **Espaçamento:** ★ `--gap-messages` 1,25rem (20 px).
- **Tipografia:** Source Sans 3 fica. O corpo e as legendas mantêm a escala atual.

### 1.3 Regras de interação (página "Lina · Fundações", quadro 04)

Reescrever as regras para:
- **Primária preta:** hover em neutral-800, pressed em preto, foco por anel de 2 px.
- **Pílulas:** hover só escurece a borda ou a sombra.
- **Itens da lista de fontes:** hover com tint e selecionado com fundo `source-highlight`, sem mudar o peso da fonte.
- **Botões só de ícone:** sem mudança.

### 1.4 Entregáveis da etapa

- Página "Lina · Fundações" do Penpot refeita: quadro 01 Cores (paletas novas e papéis nos dois temas, com a amostra do gradiente), 02 Tipografia, 03 Espaçamento (com raios e sombras) e 04 Interação.
- Tokens atualizados nos conjuntos `Lina/Global`, `Lina/Claro` e `Lina/Escuro`.
- Relatório de contraste por script para todos os pares texto/fundo e controle/fundo, nos dois temas.

**PARADA 1:** mostrar as fundações e as regras de interação. Os componentes só começam com aprovação.

## Etapa 2 · Componentes (um por vez, com a matriz de estados)

Ordem pensada pela tela da conversa. Para cada um: desenhar com a anatomia (legenda, exemplos, matriz de estados), listar as telas afetadas e propagar depois da aprovação. **Editar os componentes principais no lugar**, porque instâncias novas criadas pelo plugin perdem os componentes aninhados.

| # | Componente | Mudança |
|---|---|---|
| 1 | **Button** | Primary preta. IconOnly redondo, que é o botão de enviar. Secondary em pílula. Os 48 estados herdam a cor pelos tokens; revisar só raio e foco. |
| 2 | **ChatHeader** (Desktop/Mobile × Default/Scrolled) | Sem fundo próprio. No estado Scrolled, superfície translúcida com sombra. Sem "Nova conversa". Data em pílula translúcida. O tema vira Button IconOnly com sol e lua. |
| 3 | **QuestionBubble** (Default/Long/NotSent) | `bubble-user`, texto branco, raio de 20 px com o canto superior direito em 0, horário abaixo. NotSent com a ação "Tentar de novo". |
| 4 | **SourceList** (novo) | Título "FONTES" e itens com ícone FileText e nome do arquivo. Estados de item: Default/Hover/Focus/Selected. |
| 5 | **AnswerBlock** | Vira o balão `bubble-assistant`: "Lina" em negrito, texto, SourceList e horário abaixo, sem avatar e sem selo. As 9 variantes atuais são revistas:<br>• **Answered**, **SourcesKept** e **OtherDate** (nota "respondida para dd/mm/aaaa"): balão completo;<br>• **Escalated**: só texto e fontes; o encaminhamento vira o evento do item 6;<br>• **Draft**: rascunho sem fontes, com TypingIndicator;<br>• **Incomplete**: "Tentar de novo";<br>• **TechnicalError**: mantém o Alert de erro;<br>• **Staff**: linha do trace. |
| 6 | **ConversationEvent** (novo) | Pílula centralizada com ícone em círculo lilás, título, detalhe e linha abaixo. Tipo inicial: Escalated (encaminhamento com ticket). |
| 7 | **SourcePanel** (novo) | Desktop: painel lateral de `--source-panel-width` com o nome do arquivo, versão e vigência, o documento inteiro e o item citado destacado com `source-highlight` e rolagem até ele. Celular: folha de baixo usando `--sheet-handle-*`. Estados: aberto, carregando e erro ao abrir. |
| 8 | **TextField → Composer** | Variante Multi em pílula branca com sombra e Button IconOnly preto. Estados atuais preservados: Default/Hover/Focus/Filled/Disabled/Error/NearLimit. O rótulo visível sai e passa a ser rótulo acessível. |
| 9 | **Alert** | Mantém o formato de card, aprovado pela pessoa. Recolorir pelos tokens. Tone Warning fica sem uso na conversa, e o encaminhamento não usa Alert. |
| 10 | **Avatar, TypingIndicator, Spinner, Card, DateField, SegmentedControl/Segment, Icon** | Recolorir pelos tokens. Auditar o uso:<br>• Avatar: só no cabeçalho e no "pensando";<br>• SegmentedControl: sai se o tema virar IconOnly;<br>• ícones sem uso (ThumbsUp/Down, Copy) saem do conjunto. |
| 11 | **Badge, CitationMarker** | Remover da biblioteca: selos e marcadores saíram do design. Antes, confirmar que não há instâncias. |

**PARADA 2, por componente ou lote pequeno:** mostrar a mudança e a lista de telas e páginas afetadas: Componentes, Conversa · Cabeçalho, Conversa · Pergunta e Conversa · Resposta.

## Etapa 3 · Telas e propagação

- Atualizar as páginas "Lina · Conversa · Cabeçalho", "Pergunta" e "Resposta", com matriz de estados, exemplos e notas sem texto obsoleto.
- Criar a página "Lina · Conversa · Fontes" para o SourcePanel no computador e no celular.
- Atualizar o quadro "00 · Índice" da página de Componentes, com os componentes novos e removidos.
- Montar uma tela completa de conversa (computador e celular, claro e escuro) como referência para a Fase 10.

## Etapa 4 · Código e documentação

- **`frontend/tokens.css`:** reescrever paletas e papéis conforme a Etapa 1, com o gradiente como `--gradient-canvas` (dois `radial-gradient`) e os tokens novos. Hoje não há código de frontend além deste arquivo.
- **`frontend/DESIGN.md`:**
  - Reescrever **Sensação**, **Marca** e **Tema claro/escuro**: base fria, gradiente azul e lilás, primária preta, petróleo no balão do usuário, lilás para eventos; a Glina deixa de ser a base e o laranja fica só na ilustração.
  - Em **Referências**, registrar a referência visual (chat com vidro e pílulas) e a mudança na verificabilidade: lista de arquivos com painel do documento inteiro, em vez de marcador ao lado da frase.
  - Adicionar ao **Registro de decisões** (2026-12-01/02) as decisões listadas no Contexto.
  - Em **Questões em aberto**, resolver "como o trecho citado será aberto" com o painel lateral no computador e a folha no celular.
- **`CLAUDE.md` §13 (Fase 10):** alinhar o texto ao design:
  - trocar "cards de citação (documento, versão, item, trecho)" por "lista de fontes + painel do documento com o item citado destacado";
  - remover "selo da ação" e a seção "limites da informação";
  - trocar o encaminhamento por evento na conversa.

  O §1 continua: os dados da resposta mantêm documento, versão, item e trecho, e o painel os mostra.
- **Memória:** atualizar `lina-design-no-generic-ai-look.md` com o estado final.

## Etapa 5 · Limpeza

Apagar a página `Exploration · Identidade da conversa (temporary)` pelo id, depois de confirmar que ela só contém a exploração.

## Notas de execução no Penpot (aprendidas nesta sessão)

- No Penpot, os filhos de um layout flex ficam em ordem inversa à visual. Usar `setParentIndex` e conferir o `y`.
- `justifyContent` aceita `"end"`, não `"flex-end"`.
- Em `fills`, o primeiro item fica por cima: o gradiente vem antes da cor base.
- Ao recolorir, criar objetos de fill e stroke novos, sem espalhar os antigos, para não herdar a referência da cor anterior.
- Atribuir strokes por lado em board falhou. Não precisa: a borda lateral é proibida.
- A aba do Penpot é suspensa pelo navegador. Fazer chamadas curtas e pedir à pessoa para focar a aba quando cair.

## Verificação

- Script de contraste WCAG para todos os pares nos dois temas: texto ≥ 4,5:1, controles, bordas e anel de foco ≥ 3:1. O relatório vai na resposta da Parada 1.
- `grep -rni "f4f2ed\|fcfaf5\|e7e2d8" frontend/` sem ocorrências. No Penpot, nenhuma forma com fills quentes antigos (checar por `findShapes` com cores da paleta neutral antiga).
- No Penpot, nenhuma forma com `strokeWidthLeft > 0` e os outros lados em 0.
- Contagem de tokens por conjunto registrada no `DESIGN.md`. Os tokens `--palette-*` e `--color-*` do Penpot batem com o `tokens.css`, com comparação por script.
- `export_shape` de cada página (Fundações, Componentes, Conversa · *) nos temas Claro e Escuro, com revisão visual.
- `craft-critique` na tela completa de conversa antes de entregar.
