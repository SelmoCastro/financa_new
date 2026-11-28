# Deploy, releases e rollback

O FinanzaAI usa Docker Compose no desenvolvimento e na VPS. A produção roda atrás do Nginx da Hostinger e usa o PostgreSQL existente. As instruções de instalação e recuperação ficam no [guia da VPS](../../deploy/README.md).

## Publicação web e API

1. Abra um pull request para `master` e aguarde a aprovação do CI.
2. Faça o merge. O CI de `master` testa backend, web e mobile. O workflow **Deploy VPS** publica o SHA aprovado se ele ainda estiver na ponta da branch.
3. Confira os checks públicos de HTTPS, APK, login e extrato. O workflow registra o SHA publicado na VPS.

O script faz backup do PostgreSQL antes das migrações, substitui os containers e verifica a aplicação. Se o health check falhar, tenta restaurar os containers anteriores. A recuperação do aplicativo preserva as migrações já aplicadas.

## APK e versionamento

O fluxo de release por tag prepara, assina e publica o APK. O workflow confere se a API em produção anuncia a versão e o arquivo corretos. O deploy web e API pode ocorrer independentemente de um novo APK.

## Segredos

Configure as credenciais SSH, a conta E2E e a assinatura Android nos segredos do GitHub. As credenciais da aplicação ficam na VPS. Consulte os workflows e o guia da VPS para os nomes e a configuração de cada valor.
