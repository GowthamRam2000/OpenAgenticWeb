#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${PUBLIC_ORIGIN:?} ${PEER_ORIGIN:?}"
node studio/challenge/network.mjs
for role in peer flagship; do
  case "$role" in
    peer) service=${VERIFIER:-oaw-verifier} ;;
    flagship) service=${HUB:-oaw-hub} ;;
  esac
  case "${1:-}" in
    fly)
      fly deploy . --app "$service" --config deploy/fly.toml --dockerfile "deploy/Dockerfile.$role" \
        --env "PUBLIC_ORIGIN=$PUBLIC_ORIGIN" --env "PEER_ORIGIN=$PEER_ORIGIN" ;;
    run)
      image="${REGISTRY:?}/$service:$(git rev-parse --short HEAD)"
      docker buildx build --platform linux/amd64 --push -t "$image" -f "deploy/Dockerfile.$role" .
      gcloud run deploy "$service" --region "${REGION:?}" --image "$image" --allow-unauthenticated \
        --set-env-vars "PUBLIC_ORIGIN=$PUBLIC_ORIGIN,PEER_ORIGIN=$PEER_ORIGIN" ;;
    *) echo 'Usage: deploy/publish.sh fly|run' >&2; exit 2 ;;
  esac
done
