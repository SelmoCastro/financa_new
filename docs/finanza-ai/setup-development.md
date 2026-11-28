# Desenvolvimento local

## Docker Compose

O arquivo `compose.yaml` na raiz sobe PostgreSQL, API, Vite e Expo/Metro. Configure o `.env` da raiz a partir de `.env.example` e preencha `FINANZA_DEV_JWT_SECRET` e `FINANZA_DEV_ENCRYPTION_KEY` com valores hexadecimais distintos de 64 caracteres.

```bash
docker compose up --build --wait
docker compose ps
docker compose logs -f backend frontend mobile
```

A API abre na porta `3000`, a web na `5173` e o Metro na `8081`. O front-end usa o proxy Vite para encaminhar `/api/` ao backend na rede interna. O PostgreSQL usa um volume persistente, acessível pela rede interna do Compose. Para inspecionar a base, use `docker compose exec postgres psql -U finanza_dev -d finanza_dev`.

Para sincronizar alterações no código em execução, rode `docker compose watch --no-up` em outro terminal. Após mudar dependências do backend, Dockerfiles ou o esquema Prisma, execute `docker compose up --build --wait` novamente. O serviço `schema` aplica o esquema ao banco local com `prisma db push` e interrompe a inicialização se o Prisma detectar perda de dados. O histórico de migrações existente falha em um banco vazio na migração `20260418_add_budget_goal_indexes`, pois ela referencia a coluna `Goal.deletedAt`, ausente no esquema criado pelas migrações anteriores. O Compose da VPS continua usando `prisma migrate deploy`.

### Expo no Android

O contêiner serve o bundle JavaScript. Instale um development build do FinanzaAI no Android para conectar o aparelho ao Metro. Por USB, encaminhe as duas portas.

```bash
adb reverse tcp:8081 tcp:8081
adb reverse tcp:3000 tcp:3000
```

Abra `http://localhost:8081` no launcher do development build. Para conexão por Wi-Fi, configure `FINANZA_MOBILE_HOST` com o IPv4 da sua máquina na rede e `FINANZA_BIND_ADDRESS=0.0.0.0` no `.env` da raiz. Rode `docker compose up --wait` para aplicar a configuração e use `http://IP_DA_MAQUINA:8081` no launcher. O build nativo exige a toolchain Android ou EAS.

### Verificações em contêineres

```bash
docker compose exec backend npm test -- --runInBand
docker compose exec frontend node --test services/sessionApi.test.mjs
docker compose exec frontend npm run build
docker compose exec mobile npx tsc --noEmit
```

`docker compose down` para os serviços e mantém o volume do PostgreSQL.

## Desenvolvimento sem Docker para a aplicação

### Pré-requisitos

- Node.js 22 (CI usa Node 22).
- npm.
- PostgreSQL 15+ local ou Docker.
- Java/Android SDK somente para build nativo mobile.
- Chave OpenRouter somente para recursos de IA.

## Instalação

```bash
git clone https://github.com/SelmoCastro/financa_new.git
cd financa_new
cd backend && npm ci
cd ../frontend && npm ci
cd ../mobile && npm ci
```

Não copie arquivos `.env` de produção. Use valores locais e uma base descartável.

## Backend

```bash
cd backend
cp .env.example .env
# edite DATABASE_URL e JWT_SECRET
npx prisma generate
npx prisma db push
npm run start:dev
```

A API inicia por padrão em `http://127.0.0.1:3000`. Para testar pelo celular na rede local:

```bash
cd backend
HOST=0.0.0.0 PORT=3101 npm run start:dev
```

## Variáveis de ambiente

Obrigatórias para iniciar:

- `DATABASE_URL`
- `JWT_SECRET` com pelo menos 32 caracteres e sem valor padrão/fraco.

Opcionais, conforme o recurso:

- `DIRECT_URL`: conexão direta do Prisma.
- `FRONTEND_URL`: origem web autorizada.
- `OPENROUTER_API_KEY`, `AI_TEXT_MODEL`, `AI_VISION_MODEL`.
- `RESEND_API_KEY`, `EMAIL_FROM` ou variáveis SMTP.
- `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_URL`, `MERCADOPAGO_WEBHOOK_SECRET`.
- `ENCRYPTION_KEY`: 64 caracteres hexadecimais para criptografia de campos.
- `CSP_REPORT_URI`.
- `PORT`, `HOST`, `NODE_ENV`.

A lista operacional exata fica em `backend/.env.example` e as validações de inicialização em `backend/src/main.ts`.

## Frontend

```bash
cd frontend
npm run dev
```

O Vite normalmente usa `http://localhost:5173`. Configure `VITE_API_URL` quando necessário; não grave URL de produção em scripts de teste locais.

## Mobile

```bash
cd mobile
npm start
# ou
npm run android
```

A URL base está em `mobile/app.json` e é lida por `mobile/services/appConfig.ts`. Para um backend local via aparelho físico, use `http://IP_DA_MAQUINA:3101` e permita a origem/rede no modo não produtivo.

## Comandos de verificação

```bash
cd backend && npm run build && npm test -- --runInBand
cd ../frontend && npx tsc --noEmit && npm run build
cd ../mobile && npx tsc --noEmit
```

## Banco local descartável

`prisma db push` é adequado para banco local descartável. Não use `--force-reset` em produção. Para mudanças versionadas, crie migração Prisma e revise o SQL antes de aplicar.

## Swagger

Com `NODE_ENV` diferente de `production`, acesse:

```text
http://localhost:3000/api/docs
```

O Swagger não deve ser exposto em produção sem uma decisão explícita de segurança.
