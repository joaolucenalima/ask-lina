# DESIGN.md · Lina

> Se este arquivo e o código divergirem, o código vale até a decisão da pessoa.

## Produto

A Lina é uma assistente de compliance em chat. Investidores e assessores perguntam com as próprias palavras e recebem a resposta em linguagem simples, com base exclusivamente na documentação oficial fictícia da gestora. Toda resposta traz a conclusão, a fonte (documento, versão, item e trecho) e o limite da informação. Sem evidência suficiente, ela diz que não sabe e encaminha para uma pessoa. [Contexto técnico](../CLAUDE.md)

- **Onde:** web responsiva, computador e celular com a mesma prioridade.
- **Tela principal:** a conversa. Tarefa: fazer uma pergunta e confiar na resposta, porque a fonte está à vista.
- **Outras telas previstas no roteiro:** painel de documentos e aba Debug (trace).

## Público e voz

Investidores e assessores. Tom **amigável, mas direto**: conclusão primeiro, frases curtas, sem rodeios e sem jargão. Ao citar a fonte, preserva a terminologia do documento. Nunca promete rentabilidade.

Português do Brasil. Datas `01/10/2026`, valores `R$ 22`, prazos por extenso como nos documentos ("cinco dias úteis").

## Sensação

Palavras: **calma, leve, acolhedora**.
Nunca como: **chat de IA / SaaS genérico**; **portal bancário burocrático** (menus e formulários densos, tabelas, azul institucional).

## Marca

- **Fonte do design system:** `frontend/src/app/styles/index.css`. O guia do Penpot (arquivo "Lina Chatbot", conjuntos `Lina/Global`, `Lina/Claro` e `Lina/Escuro`, página "Lina · Fundações") espelha o código.
- **Cores (paleta do Penpot):**
  - `neutral` cinza frio levemente azulado (`#F6F8FB` → `#111418`);
  - `teal` petróleo, o tom do macacão da ilustração (`#E3F4FA` → `#061316`);
  - `lilac` (`#F4EEFC` → `#1C062B`);
  - `success`, `warning` e `error` em tons suaves.
- **Papéis principais no tema claro:** fundo `#F1F5FD` com gradiente pálido teal e lilás; superfícies e balão da Lina em branco; balão do usuário teal-500 `#477D8D` com texto branco (4,6:1); ação primária preta `#111418` (quase branca no tema escuro); lilás para eventos da conversa.
- **Tema escuro:** fundo `#0E1216`, superfície `#1A2027`, balão `#1F262E`.
- **Tipografia:** Source Sans 3, com a fonte do sistema como reserva.
- **Ilustração:** a personagem Lina (`assets/lina-ola.png`, acenando, e `assets/lina-rosto.webp`, rosto). É uma menina com óculos redondos laranja, macacão jeans petróleo, cabelo castanho e bolsa a tiracolo.
- **Logo:** não há.

## Referências

- **chat com mascote, imagem enviada em 03/12/2026.**
  - Pegar: a leveza e a simplicidade; os ícones de contorno fino; as cores, com o gradiente pálido azul → lilás; pílulas translúcidas; campo de pergunta em pílula branca com botões redondos; balões do assistente brancos com sombra suave.
  - Evitar: balão do usuário em violeta/índigo saturado.

## Restrições

- **Plataformas:** web responsiva, computador e celular com a mesma prioridade.
- **Temas:** claro e escuro, com botão na interface. A primeira visita segue a preferência do sistema.
- **Acessibilidade:** WCAG AA. Texto com contraste de 4,5:1 ou mais; controles, bordas e foco com 3:1 ou mais; foco visível; navegação por teclado.
- **Movimento:** transições rápidas e simples, que dão leveza (tokens `--duration-quick` 150 ms e `--duration-open` 250 ms). Com `prefers-reduced-motion`, as transições são desligadas.
- **Ícones:** Phosphor, peso Regular, conjunto único.
- **Conteúdo:** só a base fictícia. Ausência de evidência e encaminhamento humano fazem parte da experiência. Aviso fixo "Ambiente FICTÍCIO — não é orientação real" (CLAUDE.md §13).

## Registro de decisões

- 2026-12-04 — A recuperação usa o botão secundário pequeno “Tentar de novo”, com preenchimento sutil ao passar o mouse. Navegação e etapa selecionada usam fundo petróleo suave e raio médio. Data e filtros usam o mesmo formato de campo. Documentos entram como um bloco. As entradas usam 250 ms e as saídas e interações rápidas usam 150 ms.
- 2026-12-03 — Computador e celular com a mesma prioridade.
- 2026-12-03 — Voz amigável, mas direta.
- 2026-12-03 — Sensação calma, leve e acolhedora. Nunca chat de IA genérico nem portal bancário burocrático.
- 2026-12-03 — Cores vêm da paleta do Penpot ("Lina Chatbot"), igual às paletas do `tokens.css`.
- 2026-12-03 — Source Sans 3 mantida.
- 2026-12-03 — Claro e escuro com botão; WCAG AA; prefers-reduced-motion; Phosphor Regular; transições rápidas e simples.
- 2026-12-03 — Novo tom informativo (`info`, azul-petróleo) para status informativos, como versões futuras.
- 2026-12-03 — A lista de Documentos usa selo suave de status: futura (info) e substituída (neutro). Isso reverte o "sem selo" só nessa página; nas respostas do chat o selo continua proibido.
- 2026-12-04 — Página Debug (traces) no estilo do Logfire: conversa → lista de perguntas → trace da pergunta. O trace mostra resumo (desfecho, duração, tokens, modelo), linha do tempo em barras (modelo teal-500, ferramenta lilac-500, verificação neutral-500) e o detalhe da etapa selecionada (trechos com situação, citação e score). Motivo: um trace por pergunta; a pessoa precisa ver onde o tempo foi gasto e o que foi lido e citado. O campo de colar o ID saiu: chega-se ao trace pela lista ou pelo link "Ver trace" da resposta. O item da sidebar se chama "Traces" (ícone Bug).
- 2026-12-04 — Escolhido o layout de tabela para Traces (substitui o de lista de perguntas, que fica no Penpot como referência dos estados e do conteúdo do detalhe). A lista mostra só os traces das conversas da própria pessoa (cookie de dono), porque os traces em disco não têm dono.
- 2026-12-04 — (Antes em teste) Layout alternativo com tabela de todos os traces (filtros, paginação) e detalhe em modal ao clicar no ID (quadros `19.T` na página "Lina · Traces"). Exigiria um endpoint de listagem, que a API ainda não tem.
- 2026-12-03 — O aviso da leitura usa o `Alert` com tom neutro (substituída) ou info (futura), com a versão sucessora e a data.
