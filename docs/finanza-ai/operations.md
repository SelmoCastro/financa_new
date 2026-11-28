# Operação e troubleshooting

## Backend não inicia

1. Confira `DATABASE_URL` e `JWT_SECRET`.
2. Rode `npx prisma generate`.
3. Rode `npx prisma validate`.
4. Verifique se a porta está livre.
5. Leia o primeiro erro de bootstrap; não trate o último stack trace como causa automaticamente.

## Erro de banco/migração

```bash
cd backend
npx prisma migrate status
npx prisma validate
npx prisma generate
```

Não use `db push` em produção para esconder divergência de migração. Faça backup e revise a migration.

## 401/403 no web

- Confirmar cookie/Bearer e expiração.
- Confirmar origem CORS.
- Para cookie, confirmar CSRF cookie + header.
- Confirmar e-mail verificado.
- Confirmar plano/guard do endpoint.
- Confirmar que o frontend não está usando bundle antigo.

## OPTIONS/404 local

`localhost` e `127.0.0.1` são origens diferentes. Use uma origem permitida pelo `setup.ts` e verifique preflight com os headers reais antes de alterar auth.

## API responde mas UI não atualiza

1. Ler a resposta diretamente da API.
2. Conferir envelope e interceptor em `frontend/services/api.ts`.
3. Fazer hard refresh.
4. Limpar cache/service worker se existir.
5. Só então investigar backend.

## Mobile não alcança API local

- Backend precisa de `HOST=0.0.0.0`.
- Use o IP da máquina, não `localhost`.
- Verifique firewall e mesma rede.
- Confira URL carregada por `appConfig.ts`.
- Pinning TLS não deve ser usado contra HTTP local sem configuração específica.

## Pinning falha

Execute `npm run verify:ssl-pins`. Compare certificado e pins publicados. Não remova pinning silenciosamente para liberar uma release.

## Pagamento não ativa Premium

- Consulte `Payment` pelo identificador externo.
- Verifique assinatura do webhook.
- Verifique idempotência.
- Confirme status retornado pelo Mercado Pago.
- Não ative apenas pela URL de retorno do checkout.

## Docker na VPS

Confira a revisão ativa e o estado dos containers:

```bash
cat /opt/finanza-deploy/active
docker ps --filter label=com.docker.compose.project=finanza-production
curl -fsS http://127.0.0.1:3100/health
```

Consulte o [guia da VPS](../../deploy/README.md) para os logs do Compose e preserve os backups ao investigar uma falha de publicação.

## Incidente financeiro

1. Pare deploys e jobs concorrentes.
2. Preserve logs e IDs de transação.
3. Determine se o problema é saldo armazenado, transação, duplicidade ou apresentação.
4. Reconcile usando o fluxo da aplicação; não edite saldo diretamente sem script auditável.
5. Faça correção transacional.
6. Execute regressão e confira histórico.
