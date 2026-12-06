#!/bin/sh
# Lance Node Windows (Playwright WebKit installé côté Windows) sur un script du projet.
# Usage : outils/nodew.sh tests/xxx.cjs [arguments...]
NODEW="${NODEW:-/mnt/c/Program Files/nodejs/node.exe}"
script="$1"; shift
exec "$NODEW" "$(wslpath -w "$script")" "$@"
