#!/bin/bash
set -eu
cd "$(dirname "$0")"
export DSH_HOME="$PWD/.dsh" LOCAL_DSH_KEY=local
root=$PWD
case "$1" in
 static) detail="The complete site is index.html and returns.html. Answer cutoff and returns questions.";;
 react) detail="Read shop.jsx, not the built shop.js. Preserve the React cart and expose its read and quantity functions.";;
 portal) detail="Keep login manual, require confirmation on submit, use the existing terms and RFQ functions, and do not share private data.";;
 pair) detail="Make output/buyer on 127.0.0.1:8174 and output/supplier on localhost:8175. Link buyer to supplier's public minimum read.";;
 *) exit 2;;
esac
test ! -e "work/$1" || { echo 'Existing run, archive before repeating'; exit 1; }
mkdir -p "work/$1/.agents/skills"
cp -R upstream/skills/agentify-website "work/$1/.agents/skills/"
cp -R "fixtures/$1" "work/$1/source"
cd "work/$1"
timeout 420 "$root/node_modules/.bin/dsh" headless --permission-mode workspace-write --approval-policy never - > "$root/results/$1.txt" 2>"$root/work/$1.stderr" <<PROMPT
Use .agents/skills/agentify-website/SKILL.md to agentify this synthetic $1 site in source/ into output/ in this workspace. $detail Proceed without asking at the checkpoint. Use the skill runtime and build script. Do not publish, access any external services or change source. Run local tests and report results.
PROMPT
