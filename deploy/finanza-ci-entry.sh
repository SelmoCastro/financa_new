#!/bin/bash
set -euo pipefail
exec /usr/bin/sudo -n -- /usr/local/sbin/finanza-ci-command "${SSH_ORIGINAL_COMMAND:-}"
