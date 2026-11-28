# Segurança e privacidade

## Controles implementados

- JWT e refresh token rotativo.
- Cookies HttpOnly para web.
- Bcrypt para senhas.
- Bloqueio por tentativas de login.
- Validação de DTOs com whitelist e rejeição de campos extras.
- CORS por allowlist.
- CSRF double-submit para mutações por cookie.
- Helmet e CSP com nonce.
- Headers de segurança complementares.
- Throttling.
- Isolamento de dados por `userId`.
- Audit log encadeado por hash.
- Criptografia opcional de campos com `ENCRYPTION_KEY`.
- Logs de erro e cliente sem tokens quando o fluxo correto de sanitização é usado.
- TLS pinning no mobile.
- Segredos fora do repositório.

## Requisitos de produção

- `JWT_SECRET` forte, único e com pelo menos 32 caracteres.
- `ENCRYPTION_KEY` com 64 caracteres hexadecimais para criptografia de campos sensíveis.
- `MERCADOPAGO_ACCESS_TOKEN` de produção; tokens `TEST-` são rejeitados quando `NODE_ENV=production`.
- `MERCADOPAGO_WEBHOOK_SECRET` obrigatório para processar webhook em produção.
- `.env` da VPS com permissão `600`.
- Swagger desativado em produção pelo código atual.
- Backend não exposto diretamente; usar proxy reverso.
- Backups protegidos e com restauração testada.

## Dados que não entram em documentação/log

Não registrar:

- senha, JWT, refresh token ou cookie;
- access token de pagamento;
- chave de criptografia;
- dados completos de cartão;
- CPF, CNPJ ou dados pessoais desnecessários;
- payload financeiro completo em log de diagnóstico.

## Mudança de segurança

Para alterar auth, CORS, CSRF, CSP, pagamentos, criptografia ou logs:

1. Escreva ameaça e impacto.
2. Adicione teste de regressão.
3. Verifique fluxo positivo e tentativa indevida.
4. Atualize este documento e o relatório de segurança aplicável.
5. Execute auditoria e build.

## Limitações conhecidas a acompanhar

- A documentação não transforma automaticamente cada configuração do Nginx/VPS em código versionado; o runbook operacional deve ser mantido junto da infraestrutura.
- Alguns checks de lint do CI usam `continue-on-error`; isso não equivale a lint limpo.
- Criptografia de campos fica desabilitada se `ENCRYPTION_KEY` não estiver configurada; produção deve tratar isso como requisito operacional.
