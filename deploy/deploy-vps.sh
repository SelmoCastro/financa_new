#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

commit=${1:-}
[[ $commit =~ ^[0-9a-f]{40}$ ]] || { echo "Informe o SHA completo do GitHub." >&2; exit 2; }
base=/opt/finanza-deploy
remote=https://github.com/SelmoCastro/financa_new.git
nginx=$(readlink -f /etc/nginx/sites-enabled/finanzaai.tech)
env_file=/opt/finanza/backend/.env
asset_cache=/var/www/finanzaai.tech/asset-cache/assets
release="$base/releases/$commit"
previous=""
swapped=0
started=0
pm2_stopped=0
export PM2_HOME=/root/.pm2

exec 9>"$base/deploy.lock"
flock 9

repo="$base/repository.git"
if [[ ! -d $repo ]]; then
  git init --bare "$repo"
fi
git -C "$repo" fetch --no-tags "$remote" refs/heads/master:refs/heads/master
if [[ $(git -C "$repo" rev-parse refs/heads/master) != "$commit" ]]; then
  echo "SHA $commit substituído por outro commit em master. Deploy ignorado."
  exit 0
fi

if [[ -s $base/active ]]; then
  read -r previous < "$base/active"
  [[ $previous =~ ^[0-9a-f]{40}$ ]]
fi
if [[ $previous == "$commit" ]]; then
  echo "SHA $commit já está ativo."
  exit 0
fi

work=$(mktemp -d "$base/stage.XXXXXX")
compose() {
  FINANZA_COMMIT="$1" docker compose -f "$base/releases/$1/deploy/compose.vps.yaml" "${@:2}"
}

cleanup() {
  local status=$?
  trap - EXIT
  if (( status != 0 )); then
    echo "Deploy de $commit falhou. Iniciando recuperação da aplicação." >&2
    if (( swapped )); then
      install -m 644 "$work/nginx.before" "$nginx" &&
        nginx -t && systemctl reload nginx || echo "Falha ao restaurar Nginx." >&2
    fi
    if (( started )); then
      if [[ -n $previous ]]; then
        compose "$previous" up -d --no-build --wait --wait-timeout 120 ||
          echo "Falha ao restaurar os containers anteriores." >&2
      else
        compose "$commit" down || echo "Falha ao parar containers da tentativa." >&2
      fi
    fi
    if (( pm2_stopped )); then
      pm2 restart finanza-api && pm2 save ||
        echo "Falha ao restaurar o processo anterior do PM2." >&2
    fi
  fi
  rm -rf -- "$work"
  exit "$status"
}
trap cleanup EXIT

mkdir "$work/source"
git -C "$repo" archive "$commit" backend frontend deploy | tar -x -C "$work/source"
test -f "$work/source/deploy/compose.vps.yaml"
cp -- "$nginx" "$work/nginx.before"
python3 "$work/source/deploy/route-finanza.py" "$nginx" > "$work/nginx.after"

if [[ ! -d $release ]]; then
  mv -- "$work/source" "$release"
fi

test "$(stat -c '%a' "$env_file")" = 600
if [[ -z $previous ]]; then
  install -m 600 "$work/nginx.before" "$base/backups/nginx.pre-docker"
  pm2 describe finanza-api > "$base/backups/pm2.pre-docker"
fi
grep -q '^ENCRYPTION_KEY=' "$env_file"
docker inspect -f '{{.State.Running}}' finanza-postgres | grep -qx true
compose "$commit" config --quiet
compose "$commit" build

# Publish hashed files before any HTML can refer to them. Keep the previous
# release available to open tabs and for rollback even after old images expire.
publish_frontend_assets() {
  local image_sha=$1 source_dir
  source_dir=$(mktemp -d "$work/frontend-assets.XXXXXX")
  docker run --rm --network none --entrypoint tar "finanza-vps-frontend:$image_sha" \
    -C /usr/share/nginx/html/assets -cf - . | tar -xf - -C "$source_dir"
  bash "$release/deploy/frontend-assets.sh" "$source_dir" "$asset_cache"
}
if [[ -n $previous ]]; then
  publish_frontend_assets "$previous"
elif [[ -d /opt/finanza/frontend/dist/assets ]]; then
  bash "$release/deploy/frontend-assets.sh" /opt/finanza/frontend/dist/assets "$asset_cache"
fi
publish_frontend_assets "$commit"

backup="$work/database.dump"
python3 - "$env_file" "$backup" "$release/backend/prisma/migrations" "$previous" <<'PY'
import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

with open(sys.argv[1]) as source:
    url = next(line.split("=", 1)[1].strip().strip("'\"")
               for line in source if line.startswith("DATABASE_URL="))
db = urlsplit(url)
if (db.hostname, db.port, db.path, db.query) != ("127.0.0.1", 5432, "/finanza", ""):
    sys.exit("A configuração atual do banco não corresponde ao PostgreSQL de produção esperado.")
env = dict(os.environ, PGPASSWORD=unquote(db.password or ""))
connection = ["-h", db.hostname, "-p", str(db.port),
              "-U", unquote(db.username or ""), "-d", "finanza"]
if not sys.argv[4]:
    query = """SELECT migration_name, CASE WHEN finished_at IS NOT NULL THEN 'applied'
               ELSE 'failed' END FROM "_prisma_migrations"
               WHERE rolled_back_at IS NULL"""
    rows = subprocess.check_output(
        ["psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", *connection, "-c", query],
        env=env, text=True,
    ).splitlines()
    applied = {row.removesuffix("|applied") for row in rows if row.endswith("|applied")}
    failed = {row.removesuffix("|failed") for row in rows if row.endswith("|failed")}
    pending = {p.parent.name for p in Path(sys.argv[3]).glob("*/migration.sql")} - applied
    if pending or failed:
        sys.exit(f"Primeira troca exige zero migrations pendentes ou com falha: {sorted(pending | failed)}")
subprocess.run(["pg_dump", *connection, "-Fc", "-f", sys.argv[2]], env=env, check=True)
PY
pg_restore --list "$backup" >/dev/null
retained_backup="$base/backups/$(date -u +%Y%m%dT%H%M%S)-$commit.dump"
mv -- "$backup" "$retained_backup"
echo "Backup PostgreSQL validado: $retained_backup"
compose "$commit" run --rm --no-deps backend ./node_modules/.bin/prisma migrate deploy

started=1
compose "$commit" up -d --no-build --wait --wait-timeout 120
curl -fsS --max-time 10 http://127.0.0.1:3100/health >/dev/null
curl -fsS --max-time 10 http://127.0.0.1:3180/ > "$work/home"
asset=$(grep -Eo '/assets/[^" ]+\.js' "$work/home" | head -1)
test -n "$asset"
curl -fsS --max-time 10 "http://127.0.0.1:3180$asset" -o /dev/null

if ! cmp -s "$work/nginx.before" "$work/nginx.after"; then
  swapped=1
  install -m 644 "$work/nginx.after" "$nginx"
  nginx -t
  systemctl reload nginx
fi
for attempt in $(seq 1 10); do
  if curl -fsSI --max-time 4 --resolve finanzaai.tech:443:127.0.0.1 https://finanzaai.tech/login > "$work/web-headers" &&
    grep -qi '^Cache-Control: no-store' "$work/web-headers"; then
    break
  fi
  sleep 1
done
grep -qi '^Cache-Control: no-store' "$work/web-headers"
curl -fsS --max-time 15 --resolve finanzaai.tech:443:127.0.0.1 https://finanzaai.tech/ > "$work/public"
cmp "$work/home" "$work/public"
curl -fsS --max-time 15 --resolve finanzaai.tech:443:127.0.0.1 "https://finanzaai.tech$asset" -o /dev/null
curl -fsS --max-time 15 --resolve api.finanzaai.tech:443:127.0.0.1 https://api.finanzaai.tech/v1/app/version > "$work/api-version"
python3 - "$release/backend/package.json" "$work/api-version" <<'PY'
import json
import sys
from pathlib import Path

expected = json.loads(Path(sys.argv[1]).read_text())["version"]
actual = json.loads(Path(sys.argv[2]).read_text())["data"]["version"]
if actual != expected:
    sys.exit(f"Versão da API esperada: {expected}; recebida: {actual}")
PY

if [[ -z $previous ]]; then
  pm2_stopped=1
  pm2 stop finanza-api
  pm2 save
fi
printf '%s\n' "$commit" > "$work/active"
mv -- "$work/active" "$base/active"
echo "FinanzaAI em produção: $commit"

# Clean old, unreferenced assets only after the current and previous builds
# have refreshed the timestamps of everything they still use.
find "$asset_cache" -maxdepth 1 -type f -mtime +30 -delete ||
  echo "Falha ao limpar assets antigos." >&2

# Retain the active and previous images and the five latest database backups.
mapfile -t backups < <(find "$base/backups" -maxdepth 1 -type f -name '*.dump' | sort -r)
if (( ${#backups[@]} > 5 )); then
  rm -f -- "${backups[@]:5}" || echo "Falha ao limpar backups antigos." >&2
fi
for old_release in "$base/releases/"*; do
  old_commit=${old_release##*/}
  if [[ $old_commit =~ ^[0-9a-f]{40}$ && $old_commit != "$commit" && $old_commit != "$previous" ]]; then
    for image in finanza-vps-backend finanza-vps-frontend; do
      if docker image inspect "$image:$old_commit" >/dev/null 2>&1; then
        docker image rm "$image:$old_commit" || echo "Falha ao limpar $image:$old_commit." >&2
      fi
    done
    rm -rf -- "$old_release" || echo "Falha ao limpar $old_release." >&2
  fi
done
