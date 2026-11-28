#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob

source_dir=$1
cache_dir=$2
assets=("$source_dir"/*)
if (( ${#assets[@]} == 0 )); then
  echo "Diretório de assets vazio: $source_dir" >&2
  exit 1
fi

install -d -m 755 "$cache_dir"
for file in "${assets[@]}"; do
  test -f "$file" && test ! -L "$file"
  destination="$cache_dir/${file##*/}"
  if [[ -e $destination ]]; then
    if ! cmp -s -- "$file" "$destination"; then
      echo "Asset imutável com conteúdo divergente: ${file##*/}" >&2
      exit 1
    fi
    touch -- "$destination"
  else
    pending=$(mktemp "$cache_dir/.pending.XXXXXX")
    trap 'unlink "$pending"' EXIT
    install -m 644 -- "$file" "$pending"
    mv -T -- "$pending" "$destination"
    trap - EXIT
  fi
done
