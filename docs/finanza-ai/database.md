# Modelo de dados

Fonte de verdade: `backend/prisma/schema.prisma`.

## Regras gerais

- Banco: PostgreSQL.
- IDs: UUID na maior parte das entidades; `ErrorReport.id` é inteiro.
- Datas: `DateTime`.
- Valores monetários principais: `String`.
- Isolamento por `userId`.
- Soft delete em várias entidades com `deletedAt`.
- Relações de usuário normalmente usam `onDelete: Cascade`.
- Relações opcionais de transação usam `SetNull` quando o recurso relacionado é removido.

## Entidades

| Modelo | Finalidade | Relações principais |
|---|---|---|
| `User` | Conta do usuário | contas, transações, metas, assinatura, auditoria |
| `Account` | Conta financeira | cartões, transações, recorrências |
| `CreditCard` | Cartão | faturas, parcelamentos, transações |
| `Category` | Categoria | transações, orçamentos, recorrências |
| `Transaction` | Receita/despesa/transferência | conta, categoria, cartão, fatura, parcela |
| `Budget` | Limite por categoria | usuário + categoria únicos |
| `Goal` | Meta financeira | usuário |
| `ImportedFitId` | Deduplicação OFX | usuário + FITID únicos |
| `Feedback` | Feedback do produto | usuário |
| `VerificationToken` | Verificação e recuperação | usuário |
| `TransactionInvite` | Compartilhamento social | remetente e destinatário |
| `Notification` | Notificações e ações | usuário |
| `Subscription` | Plano do usuário | pagamentos |
| `Payment` | Registro Mercado Pago | usuário e assinatura |
| `AiRequestLog` | Controle/auditoria de IA | usuário |
| `ErrorReport` | Erros do cliente | usuário opcional |
| `AuditLog` | Trilha de auditoria encadeada | ator, hash anterior e atual |
| `RecurringTransaction` | Regra recorrente | conta/cartão/categoria |
| `CreditCardInstallment` | Compra parcelada | cartão, conta, categoria e transações |
| `CreditCardInvoice` | Fatura mensal | cartão e transações |
| `RefreshToken` | Token rotativo | família e usuário |
| `Reseller` | Revendedor | ledger e ativações |
| `ResellerLedger` | Movimentação de créditos | revendedor e admin |
| `ResellerPremiumActivation` | Ativação Premium | revendedor e usuário alvo |

## Relações importantes

```text
User
├── Account ─── CreditCard
│       └── Transaction
├── Category ─── Budget
│       └── Transaction
├── CreditCard ─── CreditCardInvoice ─── Transaction
│              └── CreditCardInstallment ─── Transaction
├── Subscription ─── Payment
├── RecurringTransaction
├── AuditLog
└── RefreshToken
```

## Constraints relevantes

- `User.email` e `User.emailHash` são únicos.
- `Transaction(userId, fitId)` é único.
- `ImportedFitId(userId, fitId)` é único.
- `Budget(userId, categoryId)` é único.
- Tokens de verificação têm token único.
- Ledger/ativação usam campos de idempotência quando aplicável.

## Migrações

```bash
cd backend
npx prisma migrate status
npx prisma migrate dev --name descricao_da_mudanca
npx prisma generate
```

Em produção:

```bash
npx prisma migrate deploy
```

Não edite ou apague migrações já aplicadas. Antes de uma migração de produção faça backup verificável do banco e mantenha o plano de rollback.

## Cuidados

- Não converter valores financeiros para `Float` sem motivo explícito.
- Não consultar entidade do usuário apenas por `id`; combine com `userId` quando aplicável.
- Não reintroduzir o campo legado `Transaction.category` como fonte primária: o campo atual é `categoryId`; `categoryLegacy` existe por compatibilidade.
- Não usar `db push` em produção como substituto silencioso de migração.
