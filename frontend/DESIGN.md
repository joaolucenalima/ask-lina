# Lina · Brief de design

> Brief aprovado em 29/11/2026. Se o brief divergir do código, registre a diferença nas questões em aberto e mantenha o comportamento implementado até a decisão.

## Produto

A Lina é um chatbot para investidores e assessores tirarem qualquer dúvida relacionada à documentação. A primeira tela abre uma conversa em que a pessoa pode escrever a pergunta com suas próprias palavras.

A Lina responde em linguagem simples, usando exclusivamente a base oficial fictícia do projeto. As respostas citam o documento, a versão e o item que sustentam a regra, considerando a vigência aplicável. Quando os documentos forem insuficientes para responder com segurança, a Lina explica o limite e encaminha a dúvida para uma pessoa. [Contexto do projeto](../compliance-contexto-projeto.md) · [Decisões sobre as fontes](../docs/decisions.md)

## Público e voz

Investidores e assessores. A Lina fala de forma acolhedora e conversacional, com linguagem simples. A resposta deve ser compreensível sem exigir familiaridade com o regulamento. Preserve a terminologia dos documentos ao citar a fonte.

## Sensação

Proximidade, leveza e cordialidade. Evitar a aparência de portal bancário burocrático, com menus e formulários densos.

## Marca

Usar somente a paleta Glina do HackLab como referência de marca. Desenvolver uma identidade própria para a Lina, sem incorporar o logotipo do HackLab. [Página de desafios do HackLab Glina](https://hacklabglina.com/#desafios) A base continua Glina (marfim e neutros quentes), e o destaque vem do azul-petróleo da ilustração da Lina. O laranja fica só na ilustração.

Fonte do design system: `frontend/tokens.css`. A fonte da interface é a Source Sans 3 (decisão de 2026-12-01); a fonte do sistema fica só como reserva.

- **Tema claro.** Usar branco `#FFFFFF` e o marfim Glina `#F4F2ED` como base das superfícies. [Folha de estilos da paleta Glina](https://hacklabglina.com/assets/css/identity.css?v=6)
- **Tema escuro.** Derivar as superfícies escuras do marfim Glina, preservando seu subtom quente. Definir os valores nas fundações, com contraste adequado para texto e controles.

## Referências

O usuário pediu uma interface original que siga boas práticas validadas para chatbots. As aplicações abaixo são propostas para revisão.

- Apresentar o que a Lina pode responder ao abrir a conversa. Quando faltar evidência na documentação indicar o encaminhamento humano. Evitar prometer cobertura além da base. [Diretrizes de interação humano–IA, Amershi et al.](https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/)
- Tornar verificável a ligação entre a resposta e a fonte. Colocar a citação perto da afirmação que ela sustenta e permitir consultar o trecho correspondente. Evitar referências genéricas que obriguem a pessoa a procurar a regra no documento inteiro. [Estudo sobre verificabilidade, Liu et al.](https://aclanthology.org/2023.findings-emnlp.467/)

## Restrições

- Web responsiva, com a mesma prioridade para computador e celular. A conversa, a consulta às fontes e o encaminhamento precisam funcionar nos dois.
- Tema claro e escuro com seletor na interface.
- A base fictícia definida pelo projeto delimita as respostas. A ausência de evidência e o encaminhamento humano fazem parte da experiência e da avaliação.

## Registro de decisões

- 2026-11-29 — Conversa aberta como entrada para qualquer dúvida sobre a documentação.
- 2026-11-29 — Voz acolhedora e conversacional. A interface deve transmitir proximidade, leveza e cordialidade, evitando a densidade de um portal bancário.
- 2026-11-29 — Identidade própria para a Lina com a paleta Glina do HackLab como única referência de marca.
- 2026-11-29 — Computador e celular com a mesma prioridade. Temas claro e escuro selecionáveis na interface.
- 2026-11-29 — Branco e marfim no tema claro. Tons escuros derivados do marfim no tema escuro.
- 2026-11-29 — Fundações visuais e regras de interação aprovadas.  [Tokens CSS](tokens.css)
- 2026-11-29 — Guia de fundações criado no Penpot com temas Claro e Escuro e 67 tokens registrados, incluindo `--text-caption` no conjunto `Lina/Global`.
- 2026-12-01 — Paletas base Neutro e Bronze (50–900). Tokens de função derivam dos degraus.
- 2026-12-01 — Guia de fundações no Penpot agora com 88 tokens (67 anteriores + 21 `--palette-*` no conjunto `Lina/Global`).
- 2026-12-01 — Paletas de estado Success, Warning e Error (50–900, âncoras Glina no degrau 600) e 9 tokens de função por tema (`--color-{success,warning,error}`, `-bg`, `-border`), que referenciam os degraus. O Branco passou a cor base à parte, fora da escala do Neutro. O guia no Penpot tem 136 tokens (88 anteriores + 30 `--palette-*` + 18 `--color-*` de estado).
- 2026-12-01 — Bronze substituído por Petróleo (`--palette-teal-50…900`, âncora `#3D7C8D` no degrau 600) como cor de destaque. `primary`, `primary-hover`, `primary-pressed` e `focus` passam a usar o petróleo nos dois temas; os `tint-*` seguem neutros. O laranja não entra na interface, só na ilustração. O guia no Penpot segue com 136 tokens (10 `--palette-bronze-*` trocados por 10 `--palette-teal-*`). A escala petróleo foi rebalanceada em OKLCH, com passos regulares de luminosidade e o âncora `#3D7C8D` mantido no 600.
- 2026-12-01 — Todas as escalas (Neutro, Petróleo, Success, Warning e Error) reequilibradas em OKLCH, com a curva de luminosidade do Tailwind v4 (`stone`, `cyan`, `emerald`, `amber`, `red`) como referência e o estilo Glina mantido (matizes e croma terrosos). Âncoras exatas: `#F4F2ED` (agora `neutral-100`, canvas claro) e `#3D7C8D` (`teal-600`). Mapeamento: Claro com canvas e fill-1 em neutral-100, fill-2 em neutral-200, muted em neutral-600, placeholder em neutral-500, borda em neutral-400, border-hover em neutral-600 e divider em neutral-300; Escuro com text em neutral-100, muted em neutral-300, placeholder em neutral-400, borda em neutral-500, border-hover em neutral-400 e divider em neutral-700; `fill-1` e `fill-2` do Escuro derivam de neutral-100 com 8% e 17% de alfa; estados com texto em 800 (Claro) e 300 (Escuro). O guia no Penpot segue com 136 tokens.
- 2026-12-01 — Ajustes após o reequilíbrio: placeholder claro aceito em 4,38:1 (neutral-500), fundos de aviso do tema escuro mantidos escuros (o 900 de Success, Warning e Error restaurado e o 800 suavizado) e primary escuro em teal-400, com hover em teal-300, pressed em teal-500 e focus em teal-400.
- 2026-12-01 — Ícones: Phosphor, peso regular, conjunto único (`@phosphor-icons/core` 2.1.1), tamanhos 16, 20 e 24. Importados: paper-plane-right, calendar-blank, caret-down, x, info, warning, warning-circle, check-circle, file-text, arrow-square-out, user-switch (encaminhamento), sun, moon e plus.
- 2026-12-01 — Selos: "Respondido" usa success, "Encaminhado a humano" usa warning (âmbar) e "Fontes mantidas" usa neutro. O vermelho (error) fica só para falha técnica.
- 2026-12-01 — Tokens novos em `Lina/Global` e em `tokens.css`: `--control-height-m` (2.75rem), `--control-height-s` (2.25rem), `--icon-s/-m/-l` (1, 1.25, 1.5rem), `--avatar-s/-m/-l` (1.5, 2, 2.5rem), `--marker-size` (1.5rem), `--dot-size` (0.375rem), `--dot-size-s` (0.25rem), `--textarea-min-height` (6rem), `--border-width` (1px), `--border-width-strong` (2px), `--focus-ring-width` (2px) e `--focus-ring-offset` (2px). No Penpot, os tokens de tamanho, espaçamento, raio e texto passaram de rem para px numérico com o mesmo valor (ex.: `--radius-medium` 0.875rem = 14), porque o Penpot não aplicava valores em rem ao vincular. O `tokens.css` segue em rem. Nenhum token de cor foi alterado.
- 2026-12-01 — Lote 1 de componentes criado no Penpot (página "Lina · Componentes", quadros 00 a 15): Icon, Button, TextField, DateField, SegmentedControl, Badge, Alert, CitationMarker, Card, Avatar e Loading, com 168 main components em 13 component sets. Decisões: botão M com 44 px (alvo de toque) e S com 36 px; anel de foco de 2 px com 2 px de afastamento; desabilitado com menos contraste (Primary em `fill-2`); o rótulo do botão Text usa `text` com sublinhado, porque o petróleo (teal-600) fica em 4,2:1 sobre o marfim. Status de todas as peças: só design, sem código.
- 2026-12-01 — Source Sans 3 como fonte da interface (código e Penpot); carregamento self-hosted na Fase 10; fonte do sistema só como reserva.

## Questões em aberto

- Confirmar pt-BR como idioma inicial e os formatos de exibição de datas, horários e moedas. Os documentos do projeto estão em português.
- ~~Definir o conjunto de ícones~~ (resolvida em 2026-12-01: Phosphor regular) e verificar a acessibilidade dos componentes quando forem implementados.
- Definir como o trecho citado será aberto em cada tamanho de tela.
- Definir o canal de atendimento humano e como mostrar a situação do encaminhamento.
