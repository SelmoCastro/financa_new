# Fluxos de negócio

## Cadastro e acesso

Cadastro cria o usuário, armazena senha com hash, registra aceite de termos quando aplicável e inicia verificação de e-mail. Login emite sessão. Refresh gira o token. Logout invalida a sessão. Recuperação usa token temporário com expiração.

## Transação

Uma transação pertence a um usuário e pode estar associada a conta, categoria, cartão, fatura ou parcela. Receitas e despesas atualizam saldo de conta quando aplicável. Exclusão usa soft delete onde definido. Transferências criam lançamentos pareados e usam `transferGroupId`.

## Importação OFX

1. Cliente envia arquivo.
2. Backend valida e interpreta.
3. O usuário revisa lançamentos.
4. Confirma importação.
5. FITID e histórico impedem reimportação.
6. Registros aceitos são persistidos e saldos são atualizados.

## Cartão e fatura

Compra à vista ou parcelada é associada ao cartão. Parcelamento gera cronograma e transações. A fatura pode ser fechada, consultada, paga e listada no histórico. Alterações devem manter consistência entre fatura, parcelas e transações.

## Recorrência

Uma regra recorrente contém descrição, valor, tipo, periodicidade/dia e vínculos opcionais. O scheduler cria lançamentos quando a regra está ativa e o período permite. Toggle deve ser idempotente.

## Orçamento e meta

Orçamento é único por usuário/categoria. Meta acompanha alvo, valor atual e deadline. Depósitos incrementam a meta por operação validada.

## Premium

O usuário consulta plano/limites, cria checkout, aguarda confirmação por webhook e recebe estado atualizado da assinatura. Cancelamento altera o estado no domínio; o frontend não é a autoridade.

## Compartilhamento social

Uma transação pode gerar convite por e-mail. O destinatário lista convites e aceita/rejeita. O backend deve validar identidade, status e não permitir acesso a dados fora do convite.

## Offline mobile

O mobile grava dados/ações localmente quando offline, exibe pendência e sincroniza ao recuperar conexão. O servidor continua sendo a autoridade final; conflitos devem ser tratados explicitamente.

## Administração

Admin acessa estatísticas, usuários, atividade, saúde, planos, segurança e feedback. Toda ação sensível deve ter guard administrativo e registro de auditoria.

## Revenda

Admin cria/atualiza revendedor e créditos. Revendedor autentica no portal, consulta usuário por e-mail e ativa Premium consumindo créditos. Ledger e idempotência permitem reconciliação.
