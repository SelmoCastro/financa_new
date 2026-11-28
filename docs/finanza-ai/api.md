# API

## Base URL

- Desenvolvimento: `http://localhost:3000/v1`
- Produção: `https://api.finanzaai.tech/v1`
- Swagger local: `http://localhost:3000/api/docs`

O prefixo `/v1` pode aparecer no controller por versionamento explícito ou ser aplicado pelo Nest. Confirme o caminho final no Swagger/código antes de integrar um cliente novo.

## Autenticação

Clientes web usam cookies HttpOnly com credenciais; mobile pode usar Bearer. Endpoints autenticados exigem usuário válido. Alguns exigem e-mail verificado, assinatura Premium, admin ou autenticação de revendedor.

## Envelope

Resposta de sucesso típica:

```json
{
  "statusCode": 200,
  "data": {},
  "timestamp": "2026-09-27T00:00:00.000Z"
}
```

O frontend remove o envelope no cliente HTTP. Clientes externos devem tratá-lo explicitamente.

## Headers

```http
Content-Type: application/json
Authorization: Bearer <token>
X-CSRF-Token: <token-quando-cookie-e-mutacao>
```

CORS aceita apenas origens configuradas. Nunca use `origin: *` com credenciais.

## Domínios funcionais

O inventário exato, extraído dos controllers, está em [api-endpoints.md](api-endpoints.md). Os contratos de campos são definidos pelos DTOs em `backend/src/**/dto/`.

- Auth: cadastro, login, refresh, logout, verificação, senha, e-mail, exportação e exclusão.
- Transactions: CRUD, importação, transferências, dashboard, projeção e exportação.
- Accounts/Cards: contas, cartões, parcelamentos e conciliação.
- Invoices: fatura corrente, fechamento, pagamento e histórico.
- Budgets/Categories/Goals: planejamento financeiro.
- Recurring: regras recorrentes e pesos.
- AI: chat, insights, forecast e assinaturas/limites de IA.
- Payments/Subscription: Premium, preferências, pagamentos e webhook.
- Social/Notifications/Feedback/Errors: colaboração e suporte.
- Admin/Audit/Resellers: operações restritas.

## Erros

O cliente deve tratar ao menos:

- `400`: DTO inválido, campo desconhecido ou regra inválida.
- `401`: token ausente, expirado ou inválido.
- `403`: e-mail não verificado, plano insuficiente, origem/CSRF ou permissão.
- `404`: recurso inexistente ou não pertencente ao usuário.
- `409`: conflito, duplicidade ou idempotência.
- `429`: throttling/limite.
- `500`: erro interno; consultar logs sem expor detalhes ao cliente.

## Regras para novos endpoints

1. Defina DTOs de entrada e resposta.
2. Valide ownership no service.
3. Declare guards e decorators de auditoria/plano.
4. Cubra sucesso, 401/403, 400 e recurso de outro usuário.
5. Atualize o inventário.
6. Verifique no Swagger em desenvolvimento.
