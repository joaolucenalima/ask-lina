# syntax=docker/dockerfile:1
# Lina API (FICTÍCIO). Build from the repository root:
#   docker compose build api        (or)
#   docker build -f backend/Dockerfile -t lina-api --build-arg GIT_COMMIT=$(git rev-parse --short HEAD) .
#
# Layout inside the image mirrors the repository, so app/config.py finds everything:
#   /app/backend (code + .venv)  /app/corpus  /app/.cache (model + vectors)  /app/.data (volume)

ARG PYTHON_VERSION=3.15

# --- build: dependencies, embedding model and passage vectors -------------------------------
FROM python:${PYTHON_VERSION}-slim AS build

COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/app/backend/.venv \
    HF_HOME=/app/.cache/huggingface \
    HF_HUB_DISABLE_PROGRESS_BARS=1 \
    TQDM_DISABLE=1

WORKDIR /app/backend
# Dependencies first (cached layer): changes in the code do not reinstall torch.
COPY backend/pyproject.toml backend/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-project

# The code is not installed as a package: app/config.py finds the repository root from its own
# path (/app/backend/app/config.py → /app), and Python imports `app` from the working dir.
COPY backend/app ./app

# Bake the e5 model and the corpus vectors: the server starts offline and fast.
COPY corpus /app/corpus
RUN .venv/bin/python -c "from app.retrieval.index import build_index; \
idx = build_index(); print('index ok', idx.corpus_version[:12], len(idx.documents), 'docs')"

# --- runtime ----------------------------------------------------------------------------------
FROM python:${PYTHON_VERSION}-slim AS runtime

ARG GIT_COMMIT=unknown
RUN useradd --create-home --uid 10001 --shell /usr/sbin/nologin lina \
    && mkdir -p /app/.data && chown lina:lina /app/.data

COPY --from=build --chown=lina:lina /app /app

ENV PATH=/app/backend/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    HF_HOME=/app/.cache/huggingface \
    HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    HF_HUB_DISABLE_PROGRESS_BARS=1 \
    TQDM_DISABLE=1 \
    TRANSFORMERS_VERBOSITY=error \
    LINA_GIT_COMMIT=${GIT_COMMIT}

WORKDIR /app/backend
USER lina
EXPOSE 8000
VOLUME ["/app/.data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"

# One worker on purpose: the index, the rate limiter and the agent live in process memory.
CMD ["uvicorn", "app.api.main:app", "--host", "0.0.0.0", "--port", "8000", \
     "--proxy-headers", "--forwarded-allow-ips", "*"]
