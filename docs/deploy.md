# Deploy num servidor Ubuntu (Docker)

A imagem `lina-api` traz a API (FastAPI + SSE), o corpus oficial, o modelo de embeddings `intfloat/multilingual-e5-small` e os vetores dos trechos já calculados. O servidor sobe sem baixar nada da internet, exceto as chamadas à API da Anthropic. O Redis das conversas roda num segundo contêiner.

| Item | Valor |
|---|---|
| Base | `python:3.15-slim`, `torch` de CPU (sem CUDA), usuário sem root (`lina`, uid 10001) |
| Porta | 8000 (publicada só em `127.0.0.1` por padrão) |
| Dados persistentes | volume `lina-data` → `/app/.data` (tickets, cache de respostas, traces); volume `redis-data` (conversas, TTL de 3 dias) |
| Segredos | `backend/.env` no servidor, lido em tempo de execução; nunca entra na imagem |
| Processo | 1 worker uvicorn: o índice, o rate limit e o agente vivem na memória do processo |

## 1. Preparar o servidor (uma vez)

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh          # Docker Engine + plugin compose
sudo usermod -aG docker $USER && newgrp docker      # usar docker sem sudo
docker compose version                               # confere o plugin
```

## 2. Código e configuração

```bash
git clone <url-do-repositorio> lina && cd lina
cp .env.example backend/.env
nano backend/.env
```

Em `backend/.env`, no mínimo:

```dotenv
ANTHROPIC_API_KEY=sk-ant-...
# Origem do frontend que vai chamar a API (JSON):
LINA_API_CORS_ORIGINS=["https://lina.seu-dominio.com"]
# Atrás de HTTPS, o cookie de dono só trafega cifrado:
LINA_API_OWNER_COOKIE_SECURE=true
```

`chmod 600 backend/.env`: a chave da API dá acesso à sua conta da Anthropic.

## 3. Construir e subir

```bash
GIT_COMMIT=$(git rev-parse --short HEAD) docker compose --profile server up -d --build
docker compose --profile server ps                   # api e redis "healthy"
curl -s localhost:8000/health                        # {"status":"ok",...,"agent":"ready","history":"ok",...}
```

O primeiro build leva alguns minutos e baixa cerca de 1 GB (torch de CPU e o modelo e5). A imagem final fica com aproximadamente 1,5 GB. Os builds seguintes reaproveitam a camada de dependências quando só o código muda.

Teste do chat (chama a API da Anthropic, custo de centavos):

```bash
curl -N -X POST localhost:8000/api/chat -H "Content-Type: application/json" \
  -d '{"question":"Qual o prazo de resposta a reclamações?","reference_date":"2026-10-28","session_id":"teste"}'
```

## 4. Expor na rede

Por padrão, a API só escuta em `127.0.0.1:8000` do servidor. Ela não tem login e cada pergunta custa uma chamada paga, então o recomendado é pôr um proxy com HTTPS na frente. Exemplo com Caddy, que emite o certificado sozinho:

```bash
sudo apt-get install -y caddy
echo 'lina.seu-dominio.com {
    reverse_proxy 127.0.0.1:8000 {
        flush_interval -1
    }
}' | sudo tee /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

`flush_interval -1` entrega os eventos SSE na hora, sem buffer. Com nginx, use `proxy_buffering off;` e `proxy_read_timeout 120s;` no `location`.

Para acesso direto sem proxy (só em rede confiável), use `API_BIND=0.0.0.0 docker compose --profile server up -d` e libere a porta no firewall (`sudo ufw allow 8000/tcp`). O Redis nunca é exposto: ele não tem senha e só aceita conexões da rede interna do compose e de `127.0.0.1`.

## 5. Operação

| Tarefa | Comando |
|---|---|
| Logs | `docker compose --profile server logs -f api` |
| Atualizar | `git pull && GIT_COMMIT=$(git rev-parse --short HEAD) docker compose --profile server up -d --build` |
| Parar | `docker compose --profile server down` (os volumes ficam) |
| Ver um trace | `docker compose --profile server exec api python -m app.observability.tracing --last 10` |
| Backup dos dados | `docker run --rm -v lina_lina-data:/d -v $PWD:/b alpine tar czf /b/lina-data.tgz -C /d .` |

O nome real do volume aparece em `docker volume ls`: o prefixo é o nome da pasta do projeto.

## Sem `git clone` no servidor

Construa na sua máquina e envie a imagem. O servidor precisa de arquitetura x86_64; para ARM, use `--platform linux/arm64`.

```bash
docker build -f backend/Dockerfile -t lina-api:latest --build-arg GIT_COMMIT=$(git rev-parse --short HEAD) .
docker save lina-api:latest | gzip | ssh usuario@servidor 'gunzip | docker load'
```

No servidor, copie também o `docker-compose.yml` e o `backend/.env`, e suba com `docker compose --profile server up -d` (sem `--build`).


## Frontend na Vercel

Use `frontend` como diretório raiz do projeto Vercel e mantenha
`VITE_API_URL` com a origem HTTPS do backend. O rewrite em
`frontend/vercel.ts` encaminha `/api/*` pela origem do frontend.
Mantenha `LINA_API_OWNER_COOKIE_SECURE=true` no backend publicado.
Confira no preview dois envios na mesma conversa, o streaming e a
reabertura pelo menu Recentes após recarregar.
