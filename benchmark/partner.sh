#!/bin/bash
set -eu
cd "$(dirname "$0")"
dir=$(mktemp -d "$PWD/work/tours.XXXXXX")
cp -R upstream/examples/harbor_tours_agentified/. "$dir/"
# Simulate a partner moving its caller to another port without updating the guesthouse.
sed -i '' 's@http://127.0.0.1:8080@http://127.0.0.1:8180@g' "$dir/bridge/bridge-actions.js"
node upstream/skills/agentify-website/scripts/build_network.mjs "$dir/marrow_point_harbor_tours.hocon" --manifest "$dir/agent-manifest.json" --check
echo 'build passed'
node upstream/tests/linking/chrome/run_linking_check.mjs --direction gh-to-tours --tours "$dir"
