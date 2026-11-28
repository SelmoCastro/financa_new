# Arquitetura

## Visão geral

O Finanza AI é um monorepo com três aplicações independentes:

```text
Financa_new/
├── backend/   API NestJS + Prisma + PostgreSQL
├── frontend/  SPA web React + Vite
├── mobile/    aplicativo Expo/React Native + Android nativo
└── .github/   CI, release, deploy e automações
```

Em produção, o frontend é servido pelo domínio web e consome a API em `https://api.finanzaai.tech`. O backend escuta localmente no servidor e é exposto por proxy reverso. O mobile usa a URL configurada em `mobile/app.json`.

## Camadas

```text
Web / Android
    ↓ HTTPS, cookies HttpOnly ou Bearer
API NestJS
    ↓ guards, DTOs, serviços, interceptors
Prisma ORM
    ↓ DATABASE_URL / DIRECT_URL
PostgreSQL
```

Integrações externas: OpenRouter, Resend ou SMTP, Mercado Pago, Expo/EAS e serviços de e-mail/infra definidos no ambiente.

## Backend

O backend inicializa em `backend/src/main.ts` e delega a configuração global para `backend/src/setup.ts`.

Características centrais:

- Versionamento URI: endpoints da API usam `/v1`.
- `ValidationPipe` global com `whitelist`, `forbidNonWhitelisted` e `transform`.
- Envelope de resposta via `TransformInterceptor`.
- Tratamento global via `HttpExceptionFilter`.
- Helmet, CSP com nonce, CORS restrito e CSRF para mutações autenticadas por cookie.
- Throttling global configurado no módulo principal.
- JWT com access token curto e refresh tokens persistidos por família.
- Cookies HttpOnly para web e Bearer para clientes que não usam cookie.
- Swagger em `/api/docs` apenas fora de produção.

## Módulos de domínio

| Módulo | Responsabilidade |
|---|---|
| `auth` | Cadastro, login, refresh, logout, e-mail e conta |
| `users` | Perfil e administração de usuários |
| `transactions` | Receitas, despesas, transferências, importação e exportação |
| `accounts` | Contas e saldos |
| `credit-cards` | Cartões, parcelamentos e cronogramas |
| `credit-card-invoices` | Fechamento, histórico e pagamento de faturas |
| `categories` | Categorias do usuário |
| `budgets` | Orçamento por categoria |
| `goals` | Metas e depósitos |
| `recurring-transactions` | Lançamentos recorrentes e scheduler |
| `reports` | Resumos, relatórios e projeções |
| `ai` | Chat, insights, previsão e consumo de IA |
| `payments` / `subscription` | Premium, pagamentos e limites |
| `resellers` / `reseller-auth` | Portal e administração de revendedores |
| `social` | Convites para transações compartilhadas |
| `notifications` | Notificações e ações |
| `audit` | Auditoria e integridade por hash |
| `feedback` / `errors` | Feedback e relatórios de erro |
| `exchange-rate` | Cotação cambial |
| `app-version` | Versão disponível para clientes |

## Frontend web

A aplicação React usa roteamento para login, recuperação e verificação de e-mail. O dashboard principal organiza views por estado e componentes, incluindo contas, transações, metas, orçamentos, faturas, recorrências, relatórios, configurações, IA e administração.

`frontend/services/api.ts` centraliza o cliente HTTP e normaliza o envelope `{ statusCode, data, timestamp }` retornado pela API.

## Mobile

O mobile usa Expo Router. As telas ficam em `mobile/app/`, os componentes em `mobile/components/` e a integração remota em `mobile/services/`.

Há suporte implementado para:

- Secure Store e biometria.
- Cache local e operação offline.
- Filas de ações offline para transações, orçamentos, metas e recorrências.
- SQLite local.
- Verificação de atualização.
- Pinning TLS para a API.
- Importação de comprovantes e áudio.

## Fluxo de uma mutação web

1. Usuário envia formulário.
2. Frontend valida e chama `api.ts`.
3. API valida CORS/CSRF e autenticação.
4. DTO rejeita campos não declarados.
5. Guard verifica usuário, e-mail verificado, plano ou admin quando aplicável.
6. Serviço valida ownership e regra de negócio.
7. Prisma grava a operação, normalmente em transação.
8. Interceptor transforma a resposta.
9. Frontend atualiza estado, cache e notificações.

## Isolamento de dados

Consultas de usuário devem incluir `userId`. Recursos administrativos e de revendedor usam guards próprios. O `deletedAt` é usado para soft delete em entidades financeiras principais.
