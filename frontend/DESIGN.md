# Lina · Brief de design

> Brief aprovado em 29/11/2026. Se o brief divergir do código, registre a diferença nas questões em aberto e mantenha o comportamento implementado até a decisão.

## Produto

A Lina é um chatbot para investidores e assessores tirarem qualquer dúvida relacionada à documentação. A primeira tela abre uma conversa em que a pessoa pode escrever a pergunta com suas próprias palavras.

A Lina responde em linguagem simples, usando exclusivamente a base oficial fictícia do projeto. As respostas citam o documento, a versão e o item que sustentam a regra, considerando a vigência aplicável. Quando os documentos forem insuficientes para responder com segurança, a Lina explica o limite e encaminha a dúvida para uma pessoa. [Contexto do projeto](../compliance-contexto-projeto.md) · [Decisões sobre as fontes](../docs/decisions.md)

## Público e voz

Investidores e assessores. A Lina fala de forma acolhedora e conversacional, com linguagem simples. A resposta deve ser compreensível sem exigir familiaridade com o regulamento. Preserve a terminologia dos documentos ao citar a fonte.


## Sensação

Proximidade, leveza e cordialidade. A tela lembra um chat com vidro e pílulas: fundo frio com gradiente suave, balões arredondados e poucos controles. Evitar a aparência de portal bancário burocrático, com menus e formulários densos, e também a cara de SaaS genérico.

## Marca

Usar somente a paleta Glina do HackLab como referência de marca. Desenvolver uma identidade própria para a Lina, sem incorporar o logotipo do HackLab. [Página de desafios do HackLab Glina](https://hacklabglina.com/#desafios) A Glina deixou de ser a base da interface (decisão de 2026-12-02): a base é um cinza frio, o destaque vem do azul-petróleo da ilustração da Lina, a ação principal é preta e o lilás marca eventos. O laranja fica só na ilustração.

Fonte do design system: `frontend/tokens.css`. A fonte da interface é a Source Sans 3 (decisão de 2026-12-01); a fonte do sistema fica só como reserva.

- **Tema claro.** Fundo `#E2E5EC` (neutral-200) com `--gradient-canvas`: dois radiais subindo da base, azul `#8FC3D4` a 35% à esquerda e lilás `#C9A6E3` a 38% à direita. Superfícies (campo, pílulas) em branco. Balão da Lina em `#F6F8FB` (neutral-50) com sombra suave. Balão do usuário em petróleo `#2F768E` (teal-700) com texto branco (5,12:1). Primária preta `#111418` (neutral-900), usada no botão de enviar. Lilás só em eventos da conversa (ícone em círculo lilac-100/700).
- **Tema escuro.** Bases literais: fundo `#0E1216`, superfície `#1A2027`, balão da Lina `#1F262E`. O gradiente usa as mesmas cores a 12%. Primária quase branca (neutral-50) com texto neutral-900. Balão do usuário igual ao claro. Evento com lilac-300 sobre lilac-900.
- **Neutros e escalas.** `neutral` é um cinza frio levemente azulado; `teal` e `lilac` têm 10 degraus em OKLCH, com as âncoras exatas. No OKLCH, o matiz do azul fica em ≈205–225°; os "195°" do plano são HSL. `success`, `warning` e `error` não mudam: warning serve para campo perto do limite, error só para falha técnica.
- **Raios e sombras.** Balões com `--radius-bubble` (20 px) e o canto "cauda" em 0 (superior direito no usuário, superior esquerdo na Lina). Pílulas com `--radius-full`. A sombra suave (`--shadow-bubble`) em balões e pílulas é exceção registrada à regra padrão do craft "sombra só em flutuantes".
- **Proibido.** Base quente de qualquer tipo, borda só à esquerda, selos de status, avatar na mensagem, feedback (curtir/não curtir), "Copiar" e "Limites da informação" na resposta.

## Referências

O usuário pediu uma interface original que siga boas práticas validadas para chatbots. As aplicações abaixo são propostas para revisão.

- **Referência visual.** Chat com vidro e pílulas: fundo com gradiente, balões com uma quina reta, cabeçalho sem fundo próprio, data de referência em pílula translúcida e campo de pergunta em pílula branca com botão de enviar redondo.
- Apresentar o que a Lina pode responder ao abrir a conversa. Quando faltar evidência na documentação indicar o encaminhamento humano. Evitar prometer cobertura além da base. [Diretrizes de interação humano–IA, Amershi et al.](https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/)
- Tornar verificável a ligação entre a resposta e a fonte. A resposta traz, dentro do balão, a lista "FONTES" com o nome de cada arquivo. Ao clicar, abre um painel com o documento inteiro e o item citado destacado, em vez de um marcador ao lado da frase. Evitar referências genéricas que obriguem a pessoa a procurar a regra por conta própria. [Estudo sobre verificabilidade, Liu et al.](https://aclanthology.org/2023.findings-emnlp.467/)

## Restrições

- Web responsiva, com a mesma prioridade para computador e celular. A conversa, a consulta às fontes e o encaminhamento precisam funcionar nos dois.
- Tema claro e escuro com botão de ícone (sol e lua) na interface.
- A base fictícia definida pelo projeto delimita as respostas. A ausência de evidência e o encaminhamento humano fazem parte da experiência e da avaliação.

## Componentes

Novos: `SourceList` (título "FONTES" e itens com ícone de documento e nome do arquivo; estados Default/Hover/Focus/Selected), `ConversationEvent` (pílula centralizada, tipo inicial: encaminhamento com ticket) e `SourcePanel` (painel lateral no computador, folha de baixo no celular; estados aberto, carregando e erro). `TextField` na variante Multi vira `Composer`. O tema vira um `Button` IconOnly com sol e lua, e o `SegmentedControl` deve sair da biblioteca se não houver outro uso. `Badge` e `CitationMarker` foram removidos da biblioteca, assim como os ícones de feedback e de copiar. O encaminhamento não usa `Alert`: é um evento da conversa, e o card âmbar foi removido.

## Registro de decisões

As entradas até 2026-12-01 que citam base quente, Bronze, selos, marcadores ou o seletor segmentado foram **superadas** pelas decisões de 2026-12-02.

- 2026-11-29 — Conversa aberta como entrada para qualquer dúvida sobre a documentação.
- 2026-11-29 — Voz acolhedora e conversacional. A interface deve transmitir proximidade, leveza e cordialidade, evitando a densidade de um portal bancário.
- 2026-11-29 — Identidade própria para a Lina com a paleta Glina do HackLab como única referência de marca.
- 2026-11-29 — Computador e celular com a mesma prioridade. Temas claro e escuro selecionáveis na interface.
- 2026-11-29 — (superada) Base clara e quente derivada da Glina, com tons escuros derivados dela.
- 2026-11-29 — Fundações visuais e regras de interação aprovadas.  [Tokens CSS](tokens.css)
- 2026-11-29 — Guia de fundações criado no Penpot com temas Claro e Escuro e 67 tokens registrados, incluindo `--text-caption` no conjunto `Lina/Global`.
- 2026-12-01 — Paletas base Neutro e Bronze (50–900). Tokens de função derivam dos degraus. (Bronze superada logo em seguida.)
- 2026-12-01 — Guia de fundações no Penpot agora com 88 tokens (67 anteriores + 21 `--palette-*` no conjunto `Lina/Global`).
- 2026-12-01 — Paletas de estado Success, Warning e Error (50–900, âncoras Glina no degrau 600) e 9 tokens de função por tema (`--color-{success,warning,error}`, `-bg`, `-border`), que referenciam os degraus. O Branco passou a cor base à parte, fora da escala do Neutro. O guia no Penpot tem 136 tokens.
- 2026-12-01 — Bronze substituído por Petróleo (`--palette-teal-50…900`) como cor de destaque. O laranja não entra na interface, só na ilustração. (A cor primária petróleo e a âncora `#3D7C8D` foram superadas em 2026-12-02.)
- 2026-12-01 — Todas as escalas reequilibradas em OKLCH, com a curva de luminosidade do Tailwind v4 como referência. (Os neutros quentes e o canvas anterior foram superados em 2026-12-02; os estados Success, Warning e Error seguem.)
- 2026-12-01 — Ajustes após o reequilíbrio: fundos de aviso do tema escuro mantidos escuros (o 900 de Success, Warning e Error restaurado e o 800 suavizado). (O placeholder e o primary escuro antigos foram superados em 2026-12-02.)
- 2026-12-01 — Ícones: Phosphor, peso regular, conjunto único (`@phosphor-icons/core` 2.1.1), tamanhos 16, 20 e 24. Importados: paper-plane-right, calendar-blank, caret-down, x, info, warning, warning-circle, check-circle, file-text, arrow-square-out, user-switch (encaminhamento), sun, moon e plus.
- 2026-12-01 — (superada) Estados da resposta em selos de status.
- 2026-12-01 — Tokens novos em `Lina/Global` e em `tokens.css`: `--control-height-m` (2.75rem), `--control-height-s` (2.25rem), `--icon-s/-m/-l` (1, 1.25, 1.5rem), `--avatar-s/-m/-l` (1.5, 2, 2.5rem), `--dot-size` (0.375rem), `--dot-size-s` (0.25rem), `--textarea-min-height` (6rem), `--border-width` (1px), `--border-width-strong` (2px), `--focus-ring-width` (2px) e `--focus-ring-offset` (2px). No Penpot, os tokens de tamanho, espaçamento, raio e texto passaram de rem para px numérico com o mesmo valor, porque o Penpot não aplicava valores em rem ao vincular. O `tokens.css` segue em rem.
- 2026-12-01 — Lote 1 de componentes criado no Penpot (página "Lina · Componentes"), com main components em component sets. Botão M com 44 px (alvo de toque) e S com 36 px; anel de foco de 2 px com 2 px de afastamento; desabilitado com menos contraste. Status: só design, sem código. (Peças de selo e marcador removidas em 2026-12-02.)
- 2026-12-01 — Source Sans 3 como fonte da interface (código e Penpot); carregamento self-hosted na Fase 10; fonte do sistema só como reserva.
- 2026-12-02 — Novo estilo da conversa aprovado, após exploração no Penpot: cinza frio `#E2E5EC` com gradiente azul `#8FC3D4` (35%) e lilás `#C9A6E3` (38%); balão do usuário petróleo `#2F768E` com texto branco, raio de 20 px e quina superior direita em 0, horário abaixo; resposta da Lina em `#F6F8FB` com sombra suave, "Lina" em negrito, sem avatar e sem selo, quina superior esquerda em 0; primária preta `#111418` no botão de enviar; cabeçalho sem fundo próprio e sem "Nova conversa", com a data em pílula translúcida e o tema em botão de ícone; campo em pílula branca com sombra e botão redondo preto; 20 px entre mensagens. O objetivo foi sair da cara de SaaS genérico, cujo principal sinal era o marfim, hoje proibido.
- 2026-12-02 — Fontes na resposta: título "FONTES" e lista com ícone de documento e nome do arquivo, sem trecho e sem separador. O clique abre um painel com o documento inteiro.
- 2026-12-02 — Encaminhamento vira evento da conversa: pílula centralizada depois da resposta, com ícone em círculo lilás, "Encaminhado para a equipe", "Ticket #…" e, abaixo, "Uma pessoa vai responder pelo canal digital". O card âmbar sai do encaminhamento.
- 2026-12-02 — Proibidos: base quente, borda só à esquerda, selos de status, feedback, "Copiar" e "Limites da informação" na resposta.
- 2026-12-02 — Tema escuro derivado agora, com bases literais: fundo `#0E1216`, superfície `#1A2027`, balão `#1F262E`. O gradiente fica a 12%.
- 2026-12-02 — Texto secundário (`--color-text-muted`) em neutral-600 `#4F5358`, escurecido do valor interpolado (`#61646A`) para chegar a 4,5:1 ou mais no pior ponto do gradiente. Placeholder em neutral-500 `#71757B`, exceção aceita (4,35:1 sobre o balão da Lina, 4,63:1 sobre a superfície); continua mais claro que o muted.
- 2026-12-02 — Matiz do azul: os "195°" do plano são HSL; em OKLCH a escala teal fica em ≈205–225°. Âncoras exatas mantidas.
- 2026-12-02 — Sombra suave em balões e pílulas (`--shadow-bubble`) registrada como exceção à regra padrão do craft "sombra só em flutuantes".
- 2026-12-02 — `--marker-size` removido: `CitationMarker` e `Badge` saíram da biblioteca (0 instâncias). O `SegmentedControl` deve sair se o tema virar botão de ícone.
- 2026-12-02 — Paletas recalibradas: `neutral` frio (âncoras `#F6F8FB`, `#E2E5EC`, `#111418`), `teal` (`#8FC3D4`, `#2F768E`) e `lilac` nova (`#E9DDF6`, `#C9A6E3`, `#5E3F86`). Tokens novos: `--gradient-canvas`, `--color-bubble-assistant`, `--color-bubble-user`, `--color-on-bubble-user`, `--color-event-icon`, `--color-event-icon-bg`, `--color-source-highlight`, `--radius-bubble`, `--shadow-bubble` e `--gap-messages`. Primária, hover e foco passam a neutros.
- 2026-12-02 — Contraste por script: 100/100 pares contados passam (Claro 49/49, Escuro 51/51). Isentos: placeholder claro, desabilitado e divisor.
- 2026-12-02 — Contagem de tokens no Penpot após a refatoração: `Lina/Global` 114, `Lina/Claro` 38 e `Lina/Escuro` 38 (190 no total).

## Questões em aberto

- Confirmar pt-BR como idioma inicial e os formatos de exibição de datas, horários e moedas. Os documentos do projeto estão em português.
- ~~Definir o conjunto de ícones~~ (resolvida em 2026-12-01: Phosphor regular) e verificar a acessibilidade dos componentes quando forem implementados.
- ~~Definir como o trecho citado será aberto em cada tamanho de tela~~ (resolvida em 2026-12-02: painel lateral com o documento inteiro no computador e folha de baixo no celular, com o item citado destacado).
- Definir o canal de atendimento humano e como mostrar a situação do encaminhamento.
