#!/bin/bash
set -eu
cd "$(dirname "$0")"
for site in "$@"; do
  name=$(echo "$site" | tr / -)
  if ! test -f "$site/agent-manifest.json"; then echo "No manifest in $site";continue;fi
  node upstream/skills/agentify-website/scripts/serve_site.mjs "$site" --port 8197 >work/server.log 2>&1 &
  pid=$!
  trap 'kill "$pid" 2>/dev/null || true' EXIT
  sleep 0.5
  kill -0 "$pid" || { cat work/server.log; exit 1; }
  node upstream/conformance/check_site.mjs http://127.0.0.1:8197/ --local-site --scripted-only > "results/$name.check.log" 2>&1 || true
  kill "$pid"
  wait "$pid" || true
  trap - EXIT
  tail -1 "results/$name.check.log"
done
