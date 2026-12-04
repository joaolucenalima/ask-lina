# Deploy num servidor Ubuntu (Docker)

Pré-requisito: o servidor já tem Docker (com o plugin compose), nginx e certbot configurados, com o certificado emitido e o site do nginx fazendo proxy para a API.

A imagem `lina-api` já traz o corpus, o modelo de embeddings e os vetores. O Redis das conversas roda num segundo contêiner. A API escuta só em `127.0.0.1:8000`.

## 1. Código

```bash
git clone <url-do-repositorio> lina && cd lina
```

## 2. Configuração

```bash
cp .env.example backend/.env
chmod 600 backend/.env
```

Em `backend/.env`:

```dotenv
ANTHROPIC_API_KEY=sk-ant-...
LINA_API_CORS_ORIGINS=["https://<origem-do-frontend>"]
LINA_API_OWNER_COOKIE_SECURE=true
```

Os demais valores têm padrão em `backend/app/config.py`. O compose define `LINA_REDIS_URL` para o contêiner do Redis.

## 3. Subir

```bash
GIT_COMMIT=$(git rev-parse --short HEAD) docker compose --profile server up -d --build
```

## 4. Verificar

```bash
docker compose --profile server ps              # api e redis "healthy"
curl -s localhost:8000/health                   # "agent":"ready", "history":"ok"
docker compose --profile server logs -f api
```

## 5. Atualizar

```bash
git pull
GIT_COMMIT=$(git rev-parse --short HEAD) docker compose --profile server up -d --build
```

## nginx

O `location` que aponta para a API precisa entregar o SSE sem buffer:

```nginx
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_read_timeout 120s;
}
```

## Dados e backup

| Volume | Conteúdo |
|---|---|
| `lina-data` (`/app/.data`) | tickets e cache de respostas (SQLite), traces (JSONL) |
| `redis-data` | conversas (TTL de 3 dias) |

`docker compose --profile server down` mantém os volumes. O nome real tem o prefixo da pasta do projeto (`docker volume ls`). Backup:

```bash
docker run --rm -v lina_lina-data:/d -v "$PWD":/b alpine tar czf /b/lina-data.tgz -C /d .
```

## Frontend

O frontend roda na Vercel (raiz `frontend`), com `VITE_API_URL` igual à origem HTTPS da API, sem barra no final.
