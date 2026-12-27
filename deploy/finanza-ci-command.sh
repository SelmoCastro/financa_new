#!/bin/bash
set -euo pipefail
umask 077

[[ $# == 1 ]] || exit 2
request=$1
version_pattern='[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z]+([.-][0-9A-Za-z]+)*)?'
digest_pattern='[0-9a-f]{64}'

if [[ $request == check ]]; then
  test -x /usr/local/sbin/finanza-deploy
  docker compose version
  exit
fi

if [[ $request =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
  commit=${BASH_REMATCH[1]}
  /usr/local/sbin/finanza-deploy "$commit"
  if [[ $(< /opt/finanza-deploy/active) == "$commit" ]]; then
    printf '%s\n' FINANZA_SHA_ACTIVE
  fi
  exit
fi

if [[ $request == repair-static ]]; then
  file=/opt/finanza/frontend/dist/security/gtm-bootstrap.js
  [[ -f $file && ! -L $file ]]
  chmod 644 "$file"
  test "$(stat -c '%a' "$file")" = 644
  exit
fi

if [[ ! $request =~ ^(publish-release|publish-test|check-upload)\ ($version_pattern)\ ($digest_pattern)$ ]]; then
  printf '%s\n' 'Operação FinanzaAI inválida.' >&2
  exit 2
fi

operation=${BASH_REMATCH[1]}
version=${BASH_REMATCH[2]}
expected_digest=${BASH_REMATCH[5]}
if [[ $operation == publish-test && $version == *-* ]]; then
  exit 2
fi

downloads=/var/www/finanzaai.tech/downloads
filename=Financa_new_v$version.apk
incoming=$(mktemp /opt/finanza-deploy/apk.XXXXXXXX)
frontend_tmp=
public_tmp=
link_dir=
trap 'rm -f -- "$incoming" "${frontend_tmp:-}" "${public_tmp:-}"; if [[ -n $link_dir ]]; then rm -rf -- "$link_dir"; fi' EXIT
max_size=$((256 * 1024 * 1024))
timeout 12m head -c "$((max_size + 1))" > "$incoming"
size=$(stat -c '%s' "$incoming")
(( size > 0 && size <= max_size ))
actual_digest=$(sha256sum "$incoming")
[[ ${actual_digest%% *} == "$expected_digest" ]]
if [[ $operation == check-upload ]]; then
  printf '%s\n' FINANZA_UPLOAD_VERIFIED
  exit
fi

exec 8>/opt/finanza-deploy/apk.lock
flock 8
public_tmp=$(mktemp "$downloads/.$filename.XXXXXXXX")
install -m 0644 "$incoming" "$public_tmp"
if [[ $operation == publish-release ]]; then
  link_dir=$(mktemp -d "$downloads/.apk-link.XXXXXXXX")
  ln -s "$filename" "$link_dir/Financa_new.apk"
  mv -fT "$public_tmp" "$downloads/$filename"
  mv -fT "$link_dir/Financa_new.apk" "$downloads/Financa_new.apk"
else
  frontend=/opt/finanza/frontend/dist
  backups=/opt/backups/finanza-test-apk
  mkdir -p "$backups"
  backup=$(mktemp -d "$backups/$filename.XXXXXXXX")
  if [[ -e $frontend/$filename ]]; then
    cp -a -- "$frontend/$filename" "$backup/frontend.apk"
  fi
  if [[ -e $downloads/$filename ]]; then
    cp -a -- "$downloads/$filename" "$backup/downloads.apk"
  fi
  frontend_tmp=$(mktemp "$frontend/.$filename.XXXXXXXX")
  install -m 0644 "$incoming" "$frontend_tmp"
  mv -fT "$frontend_tmp" "$frontend/$filename"
  mv -fT "$public_tmp" "$downloads/$filename"
fi
printf 'APK publicado: %s\n' "$filename"
