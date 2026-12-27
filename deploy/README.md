# Deploy na VPS Hostinger

O workflow **Deploy VPS** publica frontend e API depois que o CI de `master` passa. A revisão precisa estar em `master`, branch protegida de produção. Antes da primeira troca, execute manualmente **Deploy VPS** em `master` para testar o SSH do Actions. Em seguida, execute o **CI** manualmente em `master` para publicar. Após validar a produção, configure a variável de repositório `FINANZA_DOCKER_AUTO_DEPLOY=true` para habilitar deploys por push. Reexecutar o CI de `master` também dispara uma nova tentativa. A publicação não depende da geração de um APK.

O GitHub usa `VPS_HOST`, `FINANZA_CI_SSH_KEY` e, quando configurado, `VPS_SSH_PORT` (padrão 8443). O cliente fixa a chave pública da VPS em `deploy/finanza-ci-ssh.sh`. Em uma troca de servidor ou da chave de host, atualize a chave fixada após verificar a identidade da VPS.

O Actions entra como `finanza-ci` com uma chave própria. A entrada SSH impõe `restrict,command="/usr/local/sbin/finanza-ci-entry"` em um `authorized_keys` de propriedade de root. A conta usa Bash para executar o comando forçado e fica fora dos grupos `sudo` e `docker`. Mantenha o diretório pessoal e o `authorized_keys` sob controle de root.

Instale `finanza-ci-entry.sh` como `/usr/local/sbin/finanza-ci-entry` com modo 755 e `finanza-ci-command.sh` como `/usr/local/sbin/finanza-ci-command` com modo 750, ambos de propriedade de root. Autorize apenas `finanza-ci ALL=(root) NOPASSWD: /usr/local/sbin/finanza-ci-command` em um arquivo validado por `visudo`. O comando aceita a checagem de acesso, o deploy de um SHA completo, a publicação de APK e o reparo do asset estático conhecido. O upload chega por stdin e é conferido por tamanho e SHA-256. A checagem `check-upload` confere a transferência sem publicar o arquivo.

Use a conta administrativa `finanza-admin` com chave humana separada para manutenção. Valide uma segunda sessão com `sudo` e confira integrações antigas antes de alterar o acesso direto de root.

## Preparação do servidor

Provisione `/opt/finanza-deploy/releases` e `/opt/finanza-deploy/backups` com permissões 700. Instale `deploy/deploy-vps.sh` em `/usr/local/sbin/finanza-deploy` com permissões 750. O comando usa Docker Compose, Git, Nginx, PM2, `pg_dump`, `pg_restore`, Python, `psql` e curl. Atualizações no script do servidor exigem reinstalação do arquivo.

A API reutiliza `/opt/finanza/backend/.env` e o PostgreSQL existente em `127.0.0.1:5432`. O deploy usa as portas locais 3100 (API) e 3180 (frontend). O Nginx público mantém TLS, domínio, APKs e páginas legais. O primeiro deploy exige zero migrações pendentes e grava cópias do Nginx e do estado do PM2 em `/opt/finanza-deploy/backups`. No primeiro deploy saudável, o PM2 anterior do FinanzaAI é parado. O processo da plataforma Estudos fica fora do deploy.

## Operação

- O comando confere que o SHA aprovado ainda é a ponta de `master` e serializa execuções com `flock`.
- As imagens são compiladas antes de substituir os serviços. O deploy faz backup lógico do banco e valida o arquivo antes de rodar as migrações Prisma. Após um deploy bem-sucedido, mantém os cinco backups mais recentes e as imagens da revisão ativa e da anterior.
- Depois dos health checks da API, frontend e Nginx, o SHA ativo fica em `/opt/finanza-deploy/active`.
- Se uma etapa falhar, o script tenta voltar à aplicação anterior. O rollback automático atua no código e no encaminhamento HTTP. Migrações já aplicadas seguem no banco. Planeje alterações de esquema compatíveis com a versão anterior e use o backup para uma recuperação de dados autorizada.
- Consulte os logs em GitHub Actions e, na VPS, use `docker compose` com o arquivo da revisão ativa e `FINANZA_COMMIT` igual ao SHA ativo.

A produção usa o histórico Prisma do banco existente. A migration histórica `20260418_add_budget_goal_indexes` já consta como aplicada na VPS. Em um banco vazio, ela falha porque depende da coluna `deletedAt`; o provisionamento de um banco novo precisa corrigir essa sequência separadamente.

O Nginx serve o HTML com `Cache-Control: no-store`. O deploy publica os assets com hash no diretório persistente `/var/www/finanzaai.tech/asset-cache/assets` antes de trocar o frontend. O deploy mantém os arquivos usados pelas duas revisões mais recentes e remove arquivos fora desse conjunto após 30 dias sem uso por um deploy.
