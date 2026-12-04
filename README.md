**Ask Lina — Intelligent Compliance Assistant**

This project is part of [Hacklab Glina](https://www.hacklabglina.com/#inicio). Its selected challenge is **“Compliance que fala português”** (“Compliance that speaks Portuguese”).

**Demo:** **[ask-lina.vercel.app](https://ask-lina.vercel.app/)**

Lina answers investors' and advisors' questions in plain Portuguese. It uses **only** a versioned document base from a **fictional** asset manager (fund rules, fee schedule, registration policy, and FAQ). Every answer:

1. starts with a short conclusion;
2. cites the supporting **document, version, item, and literal excerpt**;
3. explains what the source base **does not** cover;
4. when there is insufficient evidence, says *"I don't know; I'll call someone"* and opens an escalation for a human.

The central principle is **fail-closed**. Lina abstains and escalates when evidence is missing, a citation does not pass verification, the index is unavailable, or the model refuses. It never invents a rule.

---

## Architecture

```mermaid
flowchart LR
    user(["Person<br/>(browser)"])

    subgraph vercel["Vercel"]
        spa["Frontend SPA<br/>React 19 + Vite + TanStack Router<br/>streaming chat, citations,<br/>history, documents, traces"]
    end

    subgraph server["Ubuntu Server (Docker Compose)<br/><br/>"]
        nginx["nginx + certbot<br/>HTTPS"]

        subgraph api["lina-api Container (FastAPI + uvicorn)"]
            routes["HTTP API<br/>SSE /api/chat · /api/sessions<br/>/api/documents · /api/traces<br/>anonymous owner cookie · rate limiting"]
            agent["LinaAgent<br/>manual Messages API loop"]
            guards["Guardrails<br/>input guard · output guard<br/>(citations, numbers, promises)"]
            tools["Read-only tools<br/>search_passages · get_item<br/>list_effective_documents · calculate"]
            rag["Hybrid RAG<br/>BM25 + e5 embeddings (CPU)<br/>RRF fusion + effective-date filter"]
            corpus[("Fictional corpus<br/>Versioned Markdown")]
        end

        redis[("Redis<br/>conversations<br/>3-day TTL")]
        data[(".data volume<br/>SQLite: tickets and cache<br/>JSONL: traces")]
    end

    anthropic["Anthropic API<br/>Claude Haiku 5.5<br/>(official Python SDK)"]

    user --> spa
    spa -- "/api/* (rewrite)" --> nginx --> routes
    routes --> agent
    agent <--> guards
    agent -- "messages.stream<br/>structured output + tools" --> anthropic
    agent --> tools --> rag --> corpus
    routes <--> redis
    agent --> data
```

**Question flow** (`POST /api/chat`, response via Server-Sent Events):

1. **Input.** The API validates the request, applies rate limiting, and checks that the conversation (`session_id`) belongs to the requester through the anonymous cookie. The **input guard** normalizes the text and flags prompt-injection signals.
2. **Agent loop.** Claude Haiku 5.5 is invoked in streaming mode through Anthropic's official SDK. It uses **tools** to retrieve excerpts and items. The **reference date is injected by code**: the model never chooses which version is in effect.
3. **Retrieval.** BM25 and local embeddings (`intfloat/multilingual-e5-small`) are combined through RRF, leaving only the versions effective on the date. Older and future versions are used only to explain what changed.
4. **Output.** The response arrives as structured JSON (`output_config.format`). The **output guard** deterministically checks:
   - that each citation points to an excerpt returned for this question, is in effect, and was copied literally;
   - that every number in the response originates in the excerpts or in a calculation;
   - that there are no prohibited promises (guaranteed returns, "risk-free," or investment recommendations).

   If the response fails, it becomes an abstention with a ticket.
5. **Streaming.** The client receives `status` → `passages` → `delta` (draft) → `final` (answer already approved by the guard). Everything is recorded in a JSONL trace per event, with personal data masked.

---

## Technologies

| Layer | Technology |
|---|---|
| **LLM** | **[Anthropic Python SDK](https://github.com/anthropics/anthropic-sdk-python)** as the foundation for all model integration: `client.messages.stream()` + `get_final_message()`, tools with strict JSON Schema, structured output (`output_config.format`), prompt caching (`cache_control`), typed exceptions, and SDK retries |
| Agent model | `claude-haiku-5-5` (adaptive thinking, configurable `effort`) |
| Evaluation judge | `claude-opus-5-5` (LLM-as-judge with structured output, calibrated against human labels) |
| Backend | Python 3.15, FastAPI (native SSE), uvicorn, Pydantic v2, pydantic-settings, `jiter` (partial JSON from streaming) |
| Retrieval (RAG) | `rank-bm25`, `sentence-transformers` with `intfloat/multilingual-e5-small` (CPU), RRF fusion, `python-frontmatter` |
| Persistence | **Redis** (conversations and memory, sliding 3-day TTL), **SQLite** (escalation tickets and response cache), **JSONL** (daily traces) |
| Frontend | React 19, TypeScript, Vite, TanStack Router, Tailwind CSS 4, shadcn/ui + Base UI, Motion, Zod, Phosphor Icons |
| Quality | pytest (fake Anthropic client + `fakeredis`), ruff, mypy, Vitest + Testing Library, Playwright, oxlint/oxfmt |
| Infrastructure | Docker (image with CPU `torch`, embedded model and vectors), Docker Compose, nginx + certbot on an Ubuntu server, Vercel (frontend), GitHub Actions (CI) |
| Tools | `uv` (Python dependencies, `uv.lock`), npm |

---

## Results (development set)

Measured with the real agent (`claude-haiku-5-5`, `medium` effort, `v6` prompt) across the 92 cases in the development set. The complete report is in [`evals/reports/agent-dev-medium-20261203-000104.md`](evals/reports/agent-dev-medium-20261203-000104.md).

| Metric | Result |
|---|---|
| Correct action (answer / abstain / retain sources) | 91/92 |
| Abstention: recall · precision | 8/8 · 8/9 |
| Expected item cited | 81/84 |
| Expected item returned by tools | 88/88 |
| Judge (Opus 5.5): correct · supported by excerpts | 61/92 · 53/89 |
| Latency p50 · p95 | 6.9 s · 13.0 s |
| Agent cost across 92 cases | ≈ US$0.10 |

The judge was calibrated with 12 human labels: 10/12 agreement, kappa of 0.676. Most "partial" verdicts come from correct responses that contain details from items that were not cited. The final evaluation on the **holdout** set has not run yet; it runs only once, at delivery.

---

## Repository structure

```
corpus/official/      versioned fictional documents (Lina's only source)
corpus/scenarios/     test-only variants: adversarial, conflict, source removal
backend/app/          agent, guardrails, RAG, FastAPI API, tracing
backend/tests/        tests without API access (fake client) and @live tests
evals/                dev/holdout datasets, runner, metrics, judge, calibration, reports
frontend/             React SPA (chat, history, documents, traces)
docs/                 decisions (ADRs), deployment, evaluation report
docker-compose.yml    Redis (dev) + API in the "server" profile
```

---

## Running locally

Prerequisites: [uv](https://docs.astral.sh/uv/), Node.js 22+, Docker, and an Anthropic API key.

```bash
# 1. Configuration
cp .env.example backend/.env          # fill in ANTHROPIC_API_KEY

# 2. Redis (conversations and history)
docker compose up -d redis

# 3. Backend: http://127.0.0.1:8000 (interactive documentation at /docs)
cd backend
uv sync
uv run uvicorn app.api.main:app --reload

# 4. Frontend: http://localhost:3001 (proxies /api to the local backend)
cd ../frontend
npm install
npm run dev
```

From the terminal, without the frontend:

```bash
cd backend
uv run python -m app.cli "Qual é o prazo de resposta para uma reclamação?" --date 2026-10-28
```

### Tests and evaluation

```bash
cd backend
uv run pytest -m "not live"          # no API calls
uv run ruff check . ../evals && uv run mypy app ../evals

cd ../frontend && npm test

# End-to-end evaluation (calls the API; ≈ US$1 with the judge), from the root:
uv run --project backend python -m evals.run_eval --split dev
```

### Deployment

The backend runs on an Ubuntu server with Docker Compose behind nginx with HTTPS. The frontend is deployed on Vercel, which proxies `/api/*` to the server. The step-by-step instructions are in [`docs/deploy.md`](docs/deploy.md).

---

## Documentation

- [`CLAUDE.md`](CLAUDE.md): complete specification and phased roadmap.
- [`docs/decisions.md`](docs/decisions.md): architecture decision record (ADRs).
- [`docs/evaluation-report.md`](docs/evaluation-report.md): injection cases, defenses, and limitations.
- [`docs/deploy.md`](docs/deploy.md): backend deployment.
- [`frontend/README.md`](frontend/README.md): frontend commands.

## License

[MIT](LICENSE).
