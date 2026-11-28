# Backend

## Entrada e bootstrap

- `backend/src/main.ts`: valida ambiente, cria NestFactory e inicia o listener.
- `backend/src/setup.ts`: CORS, Helmet/CSP, cookies, CSRF, versionamento, pipes, interceptor, filtro e Swagger.
- `backend/src/app.module.ts`: composição dos módulos e providers globais.

O host padrão é `127.0.0.1`; em produção o proxy reverso deve ser o único ponto público.

## Convenções de API

- Prefixo versionado: `/v1`.
- Respostas normalmente seguem `{ statusCode, data, timestamp }`.
- DTOs são obrigatórios. Campos desconhecidos retornam HTTP 400.
- Endpoints autenticados exigem JWT em cookie ou Bearer conforme o cliente.
- Recursos do usuário devem validar ownership no serviço, não somente no frontend.
- Erros são normalizados pelo filtro global.

## Serviços compartilhados

- `PrismaService`: conexão e acesso ao banco.
- `EncryptionService`: criptografia opcional quando `ENCRYPTION_KEY` está configurada.
- `OcrService`: leitura de comprovantes/imagens.
- `balance-helper.ts`: atualização consistente de saldo.
- `TransformInterceptor`: envelope e serialização.
- `AuditInterceptor`: eventos auditáveis.
- `CsrfMiddleware`: double-submit cookie para mutações por cookie.
- `BehavioralThrottleMiddleware`: limitação comportamental adicional.
- `safeLog`/sanitização: evitar dados sensíveis em logs.

## Autenticação

1. `register` cria usuário e pode enviar verificação.
2. `login` aplica bcrypt, bloqueio por tentativas e emite access/refresh.
3. `refresh` gira tokens e mantém família de refresh tokens.
4. `logout` invalida tokens.
5. Operações protegidas usam JWT guard.
6. Operações que exigem conta confirmada usam `VerifiedEmailGuard`.

Nunca compare hashes bcrypt diretamente: use verificação de senha.

## IA

O módulo `ai` usa OpenRouter quando configurado. Os modelos são configuráveis por `AI_TEXT_MODEL` e `AI_VISION_MODEL`. Sem a chave, o sistema deve degradar com fallback controlado; a ausência não deve ser tratada como sucesso de uma resposta de IA.

As regras de prompts ficam em `backend/src/ai/prompts.ts`. Alteração de prompt que mude contrato ou custo deve atualizar a documentação e os testes correspondentes.

## Financeiro

- Valores financeiros são persistidos como `String` no Prisma para evitar problemas de precisão do `Float`.
- Saldos de contas devem ser atualizados na mesma transação da operação financeira.
- Transferências criam pares ligados por `transferGroupId`.
- Parcelamentos usam `CreditCardInstallment` e transações relacionadas.
- Faturas são fechadas e pagas pelo módulo de invoices.
- Recorrências são processadas pelo scheduler.
- Importação OFX usa FITID, histórico e validações para evitar duplicidade.

## Pagamentos e planos

Mercado Pago cria preferência, recebe webhook e grava `Payment`/`Subscription`. Em produção:

- usar access token de produção;
- configurar segredo do webhook;
- validar assinatura antes de processar;
- manter idempotência por identificador externo;
- não ativar Premium apenas por retorno do frontend.

## Revendedores

Há autenticação separada de revendedor, portal, créditos, ledger, ativações Premium e administração. Operações de crédito e ativação devem usar idempotency key e registrar motivo/ator no ledger.

## Adicionando módulo

1. Criar diretório em `backend/src/<dominio>`.
2. Criar controller, service, module e DTOs.
3. Adicionar modelo/migração Prisma se necessário.
4. Registrar o módulo em `app.module.ts`.
5. Aplicar guard de autenticação e plano conforme o caso.
6. Incluir ownership em todas as consultas de usuário.
7. Criar testes unitários e integração.
8. Atualizar [api-endpoints.md](api-endpoints.md), [database.md](database.md) e changelog.
9. Executar build, typecheck e testes.
