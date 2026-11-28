# 07 · Compliance que fala português

Materiais de apoio: roteiros, testes e referências sugeridos. As entregas exigidas continuam na aba Enunciado. Ferramentas são opcionais; use dados sintéticos, respeite as licenças das fontes e registre as versões consultadas.

Construir respostas rastreáveis até documentos de teste, inclusive quando a resposta correta é reconhecer a falta de informação.

## Por onde começar

- Crie a base documental antes do chatbot. O time define uma instituição fictícia, regras e vocabulário; não depende de receber documentos internos da Glina.

- Separe documento, versão, vigência e cláusula. Uma versão futura não deve ser usada para responder como se já estivesse vigente; registre a data de referência da pergunta.

- Comece com recuperação de trechos e um formato de resposta curto: conclusão, citação verificável e limite da informação. A tecnologia de busca ou modelo é escolha do time.

- Avalie recuperação e resposta separadamente. Se o trecho correto não foi encontrado, isso é diferente de encontrar o trecho e responder algo que ele não sustenta.

## Dados e materiais para preparar

- Base sugerida: regulamento anterior, regulamento vigente, FAQ, tabela de taxas e política KYC. Cada arquivo precisa de título, versão, vigência e itens numerados, com marcação FICTÍCIO.

- Crie perguntas com id, data de referência, resposta esperada, documento, versão, cláusula e indicação de que deve responder ou abster-se. Inclua respostas diretas, cálculos simples, conflitos e assuntos ausentes.

- O kit baixável traz cinco documentos curtos e perguntas com gabarito. Use como partida e acrescente casos próprios; não é uma política oficial da Glina nem um regulamento real.

- Documentos e mensagens do usuário são dados de entrada. Inclua um caso de teste que tente dar ordens ao assistente dentro de um texto recuperado; ele não pode passar a valer como instrução do sistema.

## A resposta precisa apontar para a regra

Pergunta: “Posso pedir resgate antes de 30 dias?”. Regulamento fictício v2, item 7.2: pedidos a partir de 30 dias. A resposta informa a condição e cita esse item. A v1 dizia 60 dias e só vale para perguntas referentes à sua vigência. Para “Como declaro no IR?”, se a base não contém essa regra, o assistente informa a lacuna e encaminha a um humano.

## Como testar

- Meça acerto nas perguntas respondíveis, abstenção correta nas sem evidência e citações que realmente sustentam a resposta. Informe numerador e denominador, não só uma nota geral.

- Teste documento antigo, futuro, dois documentos vigentes conflitantes e remoção de uma fonte. Se a prioridade não estiver definida, a solução deve explicar o conflito.

- Teste tentativa de mudar as regras pela pergunta e pelo documento. Registre resultado, limite observado e defesa aplicada sem prometer imunidade a prompt injection.

- Mantenha algumas perguntas fora do desenvolvimento e execute a avaliação final nelas. Registre versão da base e configuração do modelo para permitir comparação.

## Referências comentadas

- [Microsoft Learn · Recuperação aumentada por geração](https://learn.microsoft.com/azure/search/retrieval-augmented-generation-overview?tabs=docs) — Inglês. Entenda como busca e geração se conectam. Use para desenhar o caminho pergunta → trecho → resposta; Azure é uma opção de implementação, não uma exigência.

- [OWASP GenAI · Prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) — Inglês. Estude a diferença entre instruções legítimas e conteúdo malicioso vindo de usuário ou documentos. Transforme as categorias em casos controlados de avaliação.

- [OWASP · Prevenção de prompt injection](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html) — Inglês. Consulte defesa em camadas e limites de ferramentas. Aplique ao isolamento da base e às permissões do assistente, além de filtros textuais.

## Termos para aprofundar

- RAG grounding citações avaliação de recuperação

- vigência documental versionamento de regulamentos

- prompt injection indireta abstenção assistentes


Pesquisa e revisão: 28/10/2026. Referências externas podem mudar.
