#!/bin/bash
set -euo pipefail
: "${VPS_HOST:?VPS_HOST ausente}"
: "${FINANZA_CI_SSH_KEY:?FINANZA_CI_SSH_KEY ausente}"

umask 077
credentials=$(mktemp -d)
trap 'rm -rf -- "$credentials"' EXIT
printf '%s\n' "$FINANZA_CI_SSH_KEY" > "$credentials/key"
printf '%s\n' 'finanza-production ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICHMDere3pG0+bTky56xM0nN60Q/Wv4pZdYoV6K5jYdK' > "$credentials/known_hosts"
ssh -T -p "${VPS_SSH_PORT:-8443}" -i "$credentials/key" \
  -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
  -o HostKeyAlias=finanza-production -o UserKnownHostsFile="$credentials/known_hosts" \
  -o ConnectTimeout=15 -o ServerAliveInterval=20 -o ServerAliveCountMax=6 \
  "finanza-ci@$VPS_HOST" "$1"
