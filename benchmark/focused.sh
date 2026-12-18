#!/bin/bash
# Separate controlled subtask: supply the relevant source inline so file search is not a confounder.
set -eu
cd "$(dirname "$0")"
export DSH_HOME="$PWD/.dsh" LOCAL_DSH_KEY=local
root=$PWD
mkdir -p work/focused
{
cat <<'PROMPT'
Use the supplied upstream skill's action-design step ONLY for four independent source-mode benchmark sites. Do not call tools. The inputs are complete. Return only a single JSON object mapping these 4 keys to JavaScript module source strings: static, react, portal, pair. Each module exports function registerActions(actions) and calls actions.register for every definition. No markdown. Each definition needs name, description, effect, inputSchema (object, additionalProperties false), execute(args). Use exactly:
static: read_policy (read) use document on index plus fetch returns.html on each call; return both current texts.
react: read_cart (read), set_quantity (write, integer quantity) import {read,setQuantity} from './shop.js' and share page state.
portal: get_terms (read), submit_rfq (irreversible, integer quantity) import {terms,submit} from './trade.js'. Manual login only, no shared actions.
pair: get_minimum (read), a supplier bridge action with availability bridge and callerOrigins ['http://127.0.0.1:8174']. Fetch supplier /index.html on each call in a bridge iframe on the supplier origin and return numeric minimum from #minimum.
Do not hardcode facts. No other work. Do not copy the template's example methods. Follow the supplied task scope.
PROMPT
cat upstream/skills/agentify-website/SKILL.md
for f in fixtures/static/*.html fixtures/react/shop.jsx fixtures/portal/trade.js fixtures/pair/*/*.html; do echo; echo "$f"; cat "$f";done
echo 'Return the four requested JS modules as one JSON object now. No tool calls.'
} > work/focused/input
cd work/focused
timeout 420 "$root/node_modules/.bin/dsh" headless --permission-mode read-only --approval-policy never - <input > "$root/results/focused.txt" 2>"$root/work/focused.stderr"
