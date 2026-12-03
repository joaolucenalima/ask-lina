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

- **Fonte do design system:** `frontend/src/index.css`. O guia do Penpot (arquivo "Lina Chatbot", conjuntos `Lina/Global`, `Lina/Claro` e `Lina/Escuro`, página "Lina · Fundações") espelha o código. Registro da sincronização em `design-sync.json`.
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

- 2026-12-03 — Computador e celular com a mesma prioridade.
- 2026-12-03 — Voz amigável, mas direta.
- 2026-12-03 — Sensação calma, leve e acolhedora. Nunca chat de IA genérico nem portal bancário burocrático.
- 2026-12-03 — Cores vêm da paleta do Penpot ("Lina Chatbot"), igual às paletas do `tokens.css`.
- 2026-12-03 — Source Sans 3 mantida.
- 2026-12-03 — Claro e escuro com botão; WCAG AA; prefers-reduced-motion; Phosphor Regular; transições rápidas e simples.
- 2026-12-03 — Fundações do Penpot aplicadas no app: tema por data-theme seguindo o sistema, variáveis do shadcn remapeadas para os tokens Lina, componentes com raios, alturas e texto da Lina, Source Sans 3 e Phosphor instalados. Gradiente e movimento ficam só no código (design-sync.json). Os tokens ficam em `src/index.css` e o `tokens.css` foi removido.
- 2026-12-03 — Componentes do Penpot replicados no código (src/components/ui): Icon, Button, TextField, DateField, SegmentedControl, Alert, Card, Avatar, Spinner, TypingIndicator, ChatHeader, QuestionBubble, AnswerBlock, SourceList, ConversationEvent, SourcePanel e Sidebar. Componentes do shadcn sem uso apagados. Tema por SegmentedControl Claro/Escuro (sem "Sistema"); Sidebar com Conversa, Documentos e Debug (ícone Bug) nos dois estados; SourceItem só com o nome do arquivo.

## Questões em aberto

- Borda dos campos de entrada (TextField, DateField): o Penpot usa `--color-glass-stroke`; o código usa `--color-border` para atingir 3:1. Ajustar o Penpot ou aceitar a divergência.
- SourceItem selecionado: o Penpot usa `--palette-teal-50` (paleta, sem token semântico); o código usa `--color-source-highlight` (teal-100 no claro, mais forte). Criar um token semântico ou aceitar.
