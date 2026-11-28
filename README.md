# Finanza AI

> Controle financeiro pessoal com IA, dashboard web e app Android.

<p align="center">
  <img src="https://img.shields.io/badge/version-1.12.14-blue" alt="Version" />
  <img src="https://img.shields.io/badge/backend-NestJS-ea2845" alt="Backend" />
  <img src="https://img.shields.io/badge/frontend-React%20%2B%20Vite-61dafb" alt="Frontend" />
  <img src="https://img.shields.io/badge/mobile-Expo-000020" alt="Mobile" />
  <img src="https://img.shields.io/badge/database-PostgreSQL-336791" alt="Database" />
</p>

---

## Sobre

Finanza AI é uma aplicação full-stack para organizar finanças pessoais, acompanhar gastos, controlar cartões, metas e orçamentos, além de usar IA para ajudar na análise financeira.

- **Aplicação web:** https://finanzaai.tech
- **API:** https://api.finanzaai.tech
- **Repositório:** https://github.com/SelmoCastro/financa_new

O projeto possui:

- API em NestJS.
- Web app em React + Vite.
- App Android em Expo/React Native.
- Banco PostgreSQL com Prisma.
- Recursos de IA para chat, insights, categorização e leitura de comprovantes.

---

## Funcionalidades

- Dashboard financeiro com resumo mensal.
- Cadastro de receitas, despesas e transferências.
- Contas bancárias e cartões de crédito.
- Controle de faturas e compras parceladas.
- Categorias, orçamentos, metas e recorrências.
- Importação de extratos e comprovantes.
- Chat financeiro com IA.
- Insights e previsões financeiras.
- App mobile Android.
- Planos Free e Premium.

---

## Stack

| Camada | Tecnologias |
|---|---|
| Backend | NestJS 11, Prisma 5, PostgreSQL, JWT |
| Frontend | React 19, Vite 6, TypeScript, Tailwind CSS 3 |
| Mobile | Expo SDK 54, React Native 0.81, NativeWind |
| IA | OpenRouter (modelo configurável por ambiente) |
| Infra | Nginx, PM2, Docker |

---

## Desenvolvimento com Docker

Na raiz do repositório, copie o modelo para `.env` e preencha as duas chaves locais. Gere um valor diferente para cada chave com `openssl rand -hex 32` ou com o Docker.

```bash
cp .env.example .env
docker run --rm node:22-bookworm-slim node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

Depois de preencher o `.env`, inicie os serviços.

```bash
docker compose up --build --wait
```

- Web em [localhost:5173](http://localhost:5173).
- API em [localhost:3000/health](http://localhost:3000/health) e Swagger em [localhost:3000/api/docs](http://localhost:3000/api/docs).
- Metro em [localhost:8081/status](http://localhost:8081/status) para conectar um development build do app.
- PostgreSQL acessível pelos serviços do Compose, com dados persistidos no volume `postgres_data`.

Use `docker compose watch --no-up` para sincronizar alterações enquanto desenvolve e `docker compose down` para parar a pilha. Consulte o [guia de desenvolvimento](docs/finanza-ai/setup-development.md#docker-compose) para configurar o app no celular e atualizar o esquema do banco.

---

## Desenvolvimento sem Docker para a aplicação

### Pré-requisitos

- **Node.js 22**
- **PostgreSQL** — local ou Docker (`cd backend && docker-compose up -d`)
- **OpenRouter API Key** para funcionalidades de IA (obter em [openrouter.ai](https://openrouter.ai))

---

## Configuração

### 1. Clone e instale dependências

```bash
git clone https://github.com/SelmoCastro/financa_new.git && cd financa_new
cd backend && npm install && cd ..
cd frontend && npm install && cd ..
cd mobile && npm install && cd ..
```

### 2. Configure as variáveis de ambiente

Copie o arquivo de exemplo e ajuste os valores:

```bash
cp backend/.env.example backend/.env
```

Edite `backend/.env` com suas credenciais:

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABASE_URL` | Sim | Conexão com PostgreSQL |
| `JWT_SECRET` | Sim | Chave para assinar tokens JWT |
| `OPENROUTER_API_KEY` | Não (IA opcional) | Chave da API OpenRouter |
| `FRONTEND_URL` | Sim | URL do frontend (local: `http://localhost:5173`; produção: `https://finanzaai.tech`) |
| `MERCADOPAGO_ACCESS_TOKEN` | Para pagamentos | Access Token configurado somente no ambiente de execução |
| `MERCADOPAGO_WEBHOOK_SECRET` | Para pagamentos | Segredo para validar webhooks do Mercado Pago |

### 3. Prepare o banco de dados

```bash
cd backend
npx prisma generate
npx prisma db push   # ou: npx prisma migrate dev
```

### 4. Inicie em desenvolvimento

```bash
cd backend && npm run start:dev   # API em http://localhost:3000
cd frontend && npm run dev        # Web em http://localhost:5173
cd mobile && npx expo start       # App mobile
```

---

## Estrutura

```text
Financa_new/
├── backend/    # API NestJS + Prisma
├── frontend/   # Web app React + Vite
├── mobile/     # App Android Expo
└── README.md
```

---

## Rodando localmente

### Backend

```bash
cd backend
npm install
npx prisma generate
npx prisma db push
npm run start:dev
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

### Mobile

```bash
cd mobile
npm install
npx expo start
```

---

## Documentação técnica

A documentação completa, organizada por arquitetura, API, banco, backend, frontend, mobile, deploy, segurança, testes e operação está em [`docs/finanza-ai/README.md`](docs/finanza-ai/README.md).

## Segurança

O projeto usa autenticação JWT, refresh token, validação de DTOs, proteção CSRF, headers de segurança, controle de acesso por usuário e cuidados para evitar vazamento de dados sensíveis em logs.

Arquivos de ambiente, builds, APKs, chaves privadas e artefatos temporários não devem ser enviados ao repositório.

---

## Scripts úteis

| Local | Script | Descrição |
|---|---|---|
| raiz | `npm run release:patch` | Atualiza versão patch |
| backend | `npm run build` | Build da API |
| backend | `npm run start:dev` | API em desenvolvimento |
| frontend | `npm run build` | Build do frontend |
| frontend | `npm run dev` | Frontend em desenvolvimento |
| mobile | `npx expo start` | App mobile em desenvolvimento |
| mobile | `npx expo-doctor` | Valida configuração Expo |

---

## Qualidade

Antes de publicar alterações importantes:

```bash
cd backend && npm run build
cd ../frontend && npm run build
cd ../mobile && npx expo-doctor
```

---

<p align="center">
  Feito com ❤️ por <a href="https://github.com/SelmoCastro">Selmo Castro</a>
</p>

O deploy de produção após o CI de `master` está descrito no [guia da VPS Hostinger](deploy/README.md).
