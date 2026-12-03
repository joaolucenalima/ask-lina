# Arquitetura do frontend · Lina

Preferências de arquitetura e bibliotecas. Valem para todo código novo em `frontend/src`.

## Estrutura

Organização inspirada no FSD (Feature-Sliced Design):

```
src/
  routes/                        # camada de páginas (TanStack Router, file-based)
    __root.tsx                   # providers de app/, QueryClient no contexto do router
    index.tsx
    conversa.$sessionId.tsx      # ?date=&source=
    documentos.index.tsx
    documentos.$docVersion.tsx   # ex.: regulamento@2.0
    trace.$traceId.tsx
  app/                           # inicialização: providers, query-client.ts (defaults), router
  shared/                        # reutilizável e sem regra de negócio
    api/api.ts                   # wrapper sobre fetch: request<T>(), streamSse(), ApiError
    config/env.ts                # VITE_API_URL validado com zod
    lib/                         # utils, formatação de datas
    ui/                          # primitivos (button, sheet, date-field…)
    ui/lina/                     # design system da Lina espelhado do Penpot (sem dados, sem hooks)
  modules/
    <módulo>/                    # chat, documents, escalations, trace (sessions, se decidido)
      api/                       # queries.ts, mutations.ts, schemas.ts (dtos) — ver "Dados e HTTP"
      model/                     # tipos de domínio, hooks de estado do módulo
      ui/                        # componentes "conectados" do módulo
        components/              # componentes de uso único numa página
      index.ts                   # API pública do módulo
```

- `app` e `shared` têm as mesmas responsabilidades das camadas de mesmo nome no FSD.
- **`src/routes/` é a camada de páginas.** Os arquivos de rota são finos e fazem três coisas:
  - validar os search params (`validateSearch` com zod);
  - carregar dados no `loader` com `queryClient.ensureQueryData(...)`;
  - compor componentes dos módulos.
- Arquivos colocalizados numa rota usam o prefixo `-`, que o gerador de rotas ignora.
- Cada módulo separa `api`, `model` e `ui`.
- Componente usado só numa página fica em `modules/<módulo>/ui/components/`.
- `shared/ui` guarda dois tipos de componente:
  - primitivos;
  - os componentes visuais da Lina (`shared/ui/lina/`: AnswerBlock, SourcePanel, Sidebar…), que só recebem props e espelham o Penpot.
- A versão que busca dados fica no módulo e só repassa props.
- Ao mover componentes, atualizar os aliases do `components.json` (`@/shared/ui`, `@/shared/lib`) para o shadcn CLI continuar funcionando.

### Dependências entre módulos

- Cada módulo expõe só o seu `index.ts`, com exports nomeados (sem `export *`). Ninguém importa caminhos internos de outro módulo (`@/modules/x/...`).
- **Módulo não importa módulo.** A composição acontece na rota. Exemplos:
  - a citação no chat abre o SourcePanel de `documents`: o chat só chama `onSelectSource(id)`, e a rota grava a seleção no search param `source`;
  - o link do trace leva para `/trace/$traceId`.
- Tipos realmente compartilhados (ex.: `Source`) ficam em `shared` ou são exportados pelo `index.ts` do módulo dono.
- Garantir as regras no lint: `no-restricted-imports` no `.oxlintrc.json` ou o Steiger (linter do FSD). Ainda falta confirmar qual dos dois cobre os padrões necessários.

## Dados e HTTP

- **TanStack Query para todo estado do servidor de requisição/resposta.** A exceção documentada é o stream do chat (ver abaixo).
- **Nunca usar `useEffect` para chamadas HTTP.**
- `shared/api/api.ts` é um wrapper fino sobre `fetch`, sem axios, porque o chat precisa de `fetch` + `ReadableStream`. Ele concentra:
  - `request<T>(path, { schema, signal })`: monta a URL com `VITE_API_URL`, faz o parse, valida com zod e lança `ApiError` (com `status` e `body`) em erro;
  - `streamSse(path, body, { signal })`: devolve um `AsyncIterable` com os eventos `status`, `passages`, `delta`, `final` e `error`.
  - Toda chamada passa por ele: uma única camada de erros.
- Arquivos em `modules/<m>/api/`, **criados só quando houver conteúdo**:
  - `queries.ts`: fábricas de `queryOptions` que já incluem a key, ex.:
    - `documentQueries.list(referenceDate)` → `['documents', 'list', { referenceDate }]`;
    - `documentQueries.detail(docId, version)`.
    - Se as keys forem reutilizadas fora das fábricas, extraí-las para `keys.ts`.
  - `mutations.ts`: hooks de escrita.
  - `schemas.ts` (os DTOs): um schema zod por endpoint; tipos derivados com `z.infer`.
- **A `reference_date` entra na key de toda query que depende de vigência.** Sem isso, trocar a data mostraria documentos vigentes em outra data.
- O mapeamento DTO → modelo (snake_case → camelCase, `Citation` → `Source`) acontece em `api/`, no `queryFn` ou no `select`. `model/` e `ui/` nunca veem o formato do backend.

### Stream do chat

- `useChatStream(sessionId)` em `modules/chat/model/` dispara o stream num handler de evento (o envio), nunca em `useEffect`.
- O rascunho fica num `useReducer`. Um `AbortController` cancela o stream ao desmontar ou ao reenviar.
- O evento `final` é validado com o schema de `LinaAnswer`:
  - se a validação falhar, é tratado como `error`: nunca se renderiza resposta não validada (fail-closed);
  - se passar, a resposta é gravada no cache com `queryClient.setQueryData(...)`;
  - se `action === "abstain_and_escalate"`, a query de encaminhamentos é invalidada.
- Não usar `useMutation` para o progresso incremental nem o `streamedQuery` (experimental): uma pergunta não pode ser refeita automaticamente, porque cada envio gera ticket e grava memória de sessão.

### Defaults do Query (`app/query-client.ts`)

- `retry` só para falha de rede e 5xx; sem retry para 4xx.
- Documentos: `staleTime` alto (o corpus é estático para cada data) e `refetchOnWindowFocus: false`. Trace: `refetchOnWindowFocus: false`.
- Encaminhamentos: `staleTime` curto, mais invalidação depois de uma abstenção.

## Estado

Cada tipo de estado tem um lugar:

- **Servidor** → TanStack Query. Nunca copiar para `useState`.
- **URL** → search params validados na rota: data de referência (`date`), fonte selecionada (`source`), aba do trace. Sobrevivem a reload e geram links compartilháveis.
- **Interface local** → `useState` ou `useReducer`, só quando é estado de verdade. O rascunho do stream é um caso legítimo.
- **Derivado** → variável comum calculada no render. Evitar estados para mudanças simples.

## Configuração

- `VITE_API_URL` é lida em `shared/config/env.ts` e validada com zod.
- Em desenvolvimento, `server.proxy['/api']` no `vite.config.ts` aponta para o backend, para evitar mexer no CORS.

## Testes

- Vitest + Testing Library (jsdom) para componentes.
- `streamSse` é o código mais frágil do frontend. Testá-lo com um `ReadableStream` sintético, cobrindo:
  - evento partido entre chunks;
  - evento `error`;
  - `final` inválido;
  - abort.
- Queries JSON: `fetch` mockado ou MSW. Falta confirmar se o MSW suporta SSE.

## Nomes

- Arquivos em kebab-case.
- Hooks no formato `useX`; fábricas de query no formato `xQueries`.
- Código em inglês e URLs em PT-BR (`/conversa`, `/documentos`). A URL é texto que o usuário lê, então segue a regra de idioma do `CLAUDE.md` §16.

## Questões em aberto

- **Conversas recentes:** o contrato da API (`CLAUDE.md` §12) não tem endpoint de sessões. Opções:
  - (a) `session_id` gerado no cliente com `crypto.randomUUID()`, rota `/conversa/$sessionId` e recentes no `localStorage` (módulo `sessions` só com `model/`);
  - (b) `GET /api/sessions` no contrato da Fase 9.
  - Decidir e registrar em `docs/decisions.md` antes de implementar a sidebar.
- **Detalhe de documento:** a rota `/documentos/$docVersion` precisa de um endpoint de detalhe ou de itens, e o §12 só tem `GET /api/documents?reference_date=`.
