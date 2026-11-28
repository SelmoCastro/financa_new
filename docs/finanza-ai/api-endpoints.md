# Inventário de endpoints

Fonte: decorators dos controllers em `backend/src`. Os caminhos com versão explícita devem ser lidos junto com `@Controller` do arquivo; os grupos abaixo mostram o contrato lógico. DTOs são a fonte de verdade dos campos.

## Auth — `auth.controller.ts`

- `POST /v1/auth/register`
- `POST /v1/auth/login`
- `POST /v1/auth/refresh`
- `POST /v1/auth/logout`
- `POST /v1/auth/verify-email`
- `POST /v1/auth/forgot-password`
- `POST /v1/auth/reset-password`
- `POST /v1/auth/resend-verification`
- `POST /v1/auth/verify-all-emails` — operação administrativa/legada; revisar guard antes de uso.
- `GET /v1/auth/me`
- `PATCH /v1/auth/change-name`
- `POST /v1/auth/change-password`
- `POST /v1/auth/change-email`
- `DELETE /v1/auth/delete-account`
- `GET /v1/auth/export-data`

## Transações — `transactions.controller.ts`

- `POST /v1/transactions`
- `POST /v1/transactions/transfer`
- `POST /v1/transactions/import/validate`
- `POST /v1/transactions/import/receipt`
- `POST /v1/transactions/import/confirm`
- `GET /v1/transactions`
- `GET /v1/transactions/projection`
- `GET /v1/transactions/dashboard-summary`
- `GET /v1/transactions/export`
- `GET /v1/transactions/export/report`
- `GET|PATCH|DELETE /v1/transactions/:id`

## Contas e cartões

`accounts.controller.ts`:

- `POST|GET /v1/accounts`
- `GET|PATCH|DELETE /v1/accounts/:id`
- `POST /v1/accounts/:id/reconcile`

`credit-cards.controller.ts`:

- `POST|GET /v1/credit-cards`
- `GET|PATCH|DELETE /v1/credit-cards/:id`
- `POST|GET /v1/credit-cards/:cardId/installments`
- `GET /v1/credit-cards/installments/all`
- `GET /v1/credit-cards/installments/:id/schedule`
- `PATCH|DELETE /v1/credit-cards/installments/:id`

`credit-card-invoices.controller.ts`:

- `GET /v1/credit-card-invoices/:creditCardId/current`
- `POST /v1/credit-card-invoices/:creditCardId/close`
- `POST /v1/credit-card-invoices/:invoiceId/pay`
- `GET /v1/credit-card-invoices/:creditCardId/history`
- `DELETE /v1/credit-card-invoices/:invoiceId`

## Planejamento

- Categories: `POST|GET /v1/categories`, `GET|PATCH|DELETE /v1/categories/:id`
- Budgets: `POST|GET /v1/budgets`, `PATCH|DELETE /v1/budgets/:id`
- Goals: `POST|GET /v1/goals`, `GET|PATCH|DELETE /v1/goals/:id`, `POST /v1/goals/:id/deposit`
- Recurring: `POST|GET /v1/recurring-transactions`, `GET /v1/recurring-transactions/weight`, `GET|PATCH|DELETE /v1/recurring-transactions/:id`, `PATCH /v1/recurring-transactions/:id/toggle`

## IA, assinatura e pagamentos

- AI: `GET /v1/ai/insights`, `POST /v1/ai/chat`, `GET /v1/ai/forecast`, `GET /v1/ai/subscriptions`
- Subscription: `GET /v1/subscription`, `GET /v1/subscription/limits`, `GET /v1/subscription/exceeding`, `POST /v1/subscription/cancel`
- Payments: `POST /v1/payments/create-preference`, `GET /v1/payments/my-payments`, `POST /v1/payments/webhook`
- Exchange rate: `GET /v1/exchange-rate`
- App version: `GET /v1/app/version`

## Usuário, suporte e colaboração

- Users: `GET /v1/users`, `GET|PATCH|DELETE /v1/users/:id`
- Notifications: `GET /v1/notifications`, `GET /v1/notifications/unread-count`, `PATCH /v1/notifications/:id/read`, `POST /v1/notifications/read-all`, `POST /v1/notifications/:id/action`
- Social: `GET /v1/social/invites`, `POST /v1/social/invites/:id/accept`, `PATCH /v1/social/invites/:id/reject`
- Feedback: `POST|GET /v1/feedback`, `DELETE /v1/feedback/:id`
- Errors: `POST /v1/errors/report`

## Administração e auditoria

- Admin: `GET /v1/admin/stats`, `/users`, `/activity`, `/health`, `/plans`, `/security`; `PATCH /v1/admin/users/:id/plan`; `DELETE /v1/admin/users/:id`
- Audit: `GET /v1/audit/logs`, `/my`, `/verify`

## Revendedores

- Reseller auth: `POST /v1/reseller-portal/auth/login|refresh|logout`; `GET /v1/reseller-portal/auth/me`
- Portal: `GET /v1/reseller-portal/me|dashboard|ledger|activations`; `POST /v1/reseller-portal/lookup-user|activate-premium`
- Admin: `GET|POST /v1/resellers`, `GET /v1/resellers/:id`, `PATCH /v1/resellers/:id/status`, `POST /v1/resellers/:id/credits`, `GET /v1/resellers/:id/ledger|activations`

## Health

`app.controller.ts` também expõe endpoints de saúde e verificação de e-mail. Os caminhos finais devem ser confirmados no controller porque usam versionamento neutro.
