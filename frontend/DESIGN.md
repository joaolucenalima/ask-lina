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

Usar somente a paleta Glina do HackLab como referência de marca. Desenvolver uma identidade própria para a Lina, sem incorporar o logotipo do HackLab. [Página de desafios do HackLab Glina](https://hacklabglina.com/#desafios)

Fonte do design system: `frontend/tokens.css`.

- **Tema claro.** Usar branco `#FFFFFF` e o marfim Glina `#F4F2ED` como base das superfícies. [Folha de estilos da paleta Glina](https://hacklabglina.com/assets/css/identity.css?v=6)
- **Tema escuro.** Derivar as superfícies escuras do marfim Glina, preservando seu subtom quente. Definir os valores nas fundações, com contraste adequado para texto e controles.

## Referências

O usuário pediu uma interface original que siga boas práticas validadas para chatbots. As aplicações abaixo são propostas para revisão.

- Apresentar o que a Lina pode responder ao abrir a conversa. Pedir esclarecimento quando faltar informação que a pessoa possa fornecer. Quando faltar evidência na documentação, explicar o motivo e indicar o encaminhamento humano. Evitar prometer cobertura além da base. [Diretrizes de interação humano–IA, Amershi et al.](https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/)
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

## Questões em aberto

- Confirmar pt-BR como idioma inicial e os formatos de exibição de datas, horários e moedas. Os documentos do projeto estão em português.
- Definir o conjunto de ícones e verificar a acessibilidade dos componentes quando forem implementados.
- Definir como o trecho citado será aberto em cada tamanho de tela.
- Definir o canal de atendimento humano e como mostrar a situação do encaminhamento.
