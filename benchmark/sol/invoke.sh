#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
base="$PWD"
job="${1:?job id required}"
[[ "$job" =~ ^[a-z0-9_-]+$ ]] || exit 2
umask 077
export CODEX_HOME="$base/private/home-$job"
mkdir -p "$CODEX_HOME"
cp azure.toml "$CODEX_HOME/config.toml"
token=$(az account get-access-token --resource https://cognitiveservices.azure.com/ --query accessToken -o tsv --only-show-errors)
test -n "$token"
cd "$base/private/$job"
export OAW_ENTRA_TOKEN="$token"
exec "$base/node_modules/.bin/codex" exec --strict-config --skip-git-repo-check --ephemeral --json --sandbox workspace-write - 
