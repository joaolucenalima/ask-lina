# Deploy num servidor Ubuntu (Docker)

Pré-requisito: o servidor já tem Docker (com o plugin compose), nginx e certbot configurados, com o certificado emitido e o site do nginx fazendo proxy para a API.

A imagem `lina-api` traz a API (FastAPI + SSE), o corpus oficial, o modelo de embeddings `intfloat/multilingual-e5-small` e os vetores dos trechos já calculados. Por isso o contêiner sobe sem baixar nada da internet: a única saída de rede é a chamada à API da Anthropic. O Redis das conversas roda num segundo contêiner.

| Item | Valor |
|---|---|
| Base | `python:3.15-slim`, `torch` de CPU (sem CUDA), usuário sem root (`lina`, uid 10001) |
| Porta | 8000, publicada só em `127.0.0.1` |
| Dados persistentes | volume `lina-data` → `/app/.data`; volume `redis-data` (conversas) |
| Segredos | `backend/.env` no servidor, lido em tempo de execução; nunca entra na imagem |
| Processo | 1 worker uvicorn: o índice, o rate limit e o agente vivem na memória do processo |

## 1. Código

```bash
git clone <url-do-repositorio> lina && cd lina
```

## 2. Configuração

```bash
cp .env.example backend/.env
chmod 600 backend/.env
```

O `chmod 600` importa porque a chave da API dá acesso à sua conta da Anthropic. Em `backend/.env`:

```dotenv
ANTHROPIC_API_KEY=sk-ant-...
LINA_API_CORS_ORIGINS=["https://<origem-do-frontend>"]
LINA_API_OWNER_COOKIE_SECURE=true
```

`LINA_API_CORS_ORIGINS` é uma lista JSON com a origem do frontend; o padrão só aceita `localhost:3001`, de desenvolvimento. `LINA_API_OWNER_COOKIE_SECURE=true` faz o cookie de dono (que isola as conversas de cada pessoa) trafegar só por HTTPS. Os demais valores têm padrão em `backend/app/config.py`. O compose define `LINA_REDIS_URL` para o contêiner do Redis.

## 3. Subir

```bash
GIT_COMMIT=$(git rev-parse --short HEAD) docker compose --profile server up -d --build
```

A imagem não tem a pasta `.git`, então o commit entra como argumento de build e vira `LINA_GIT_COMMIT`, que é gravado em cada trace para saber qual versão respondeu. É opcional: sem ele, o trace registra `unknown`.

O primeiro build leva alguns minutos e baixa cerca de 1 GB (torch de CPU e o modelo e5); a imagem final fica com aproximadamente 1,5 GB. Os builds seguintes reaproveitam a camada de dependências quando só o código muda.

## 4. Verificar

```bash
docker compose --profile server ps              # api e redis "healthy"
curl -s localhost:8000/health                   # "agent":"ready", "history":"ok"
docker compose --profile server logs -f api
```

A API escuta só em `127.0.0.1:8000`: ela não tem login e cada pergunta é uma chamada paga, então o acesso de fora passa pelo nginx com HTTPS. O Redis também fica preso a `127.0.0.1`, porque não tem senha.

Teste do chat (chama a API da Anthropic, custo de centavos):

```bash
curl -N -X POST localhost:8000/api/chat -H "Content-Type: application/json" \
  -d '{"question":"Qual o prazo de resposta a reclamações?","reference_date":"2026-10-28","session_id":"teste"}'
```

Para ver os últimos traces dentro do contêiner:

```bash
docker compose --profile server exec api python -m app.observability.tracing --last 10
```

## 5. Atualizar

```bash
git pull
GIT_COMMIT=$(git rev-parse --short HEAD) docker compose --profile server up -d --build
```

## nginx

O `location` que aponta para a API precisa entregar o SSE sem buffer; sem `proxy_buffering off`, a resposta só aparece inteira no final, em vez de chegar em streaming:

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
| `lina-data` (`/app/.data`) | tickets e cache de respostas (SQLite), traces (JSONL, retidos por 30 dias) |
| `redis-data` | conversas (expiram 3 dias depois da última mensagem) |

`docker compose --profile server down` mantém os volumes. O nome real tem o prefixo da pasta do projeto (`docker volume ls`). Backup:

```bash
docker run --rm -v lina_lina-data:/d -v "$PWD":/b alpine tar czf /b/lina-data.tgz -C /d .
```

## Frontend

O frontend roda na Vercel, com `frontend` como diretório raiz e `VITE_API_URL` igual à origem HTTPS da API, sem barra no final (o build falha se não for). O rewrite em `frontend/vercel.ts` encaminha `/api/*` pela origem do frontend, então o cookie de dono fica no mesmo site. No preview, confira duas perguntas na mesma conversa, o streaming e a reabertura pelo menu Recentes depois de recarregar.
