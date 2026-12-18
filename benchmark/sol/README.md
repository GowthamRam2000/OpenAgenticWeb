# Codex on Azure | agentify-website evaluation

This directory is an independent evaluation suite. Use the [report](REPORT.md) for findings and the [product plan](../../docs/CODEX_AZURE_PLAN.md) for proposals. The parent directory contains an earlier pilot. Its npm dependencies, model and timing are separate.

## Reproduce

Use Python 3.14 (standard library only), Bash, Git, Azure CLI and Chrome. Tested on macOS arm64 with Python 3.14.7, Node 24.20.0 in the driver, Node 24.15.0 in the Codex smoke shell, npm 11.19.0, Chrome 159.0.8154.60 and Azure CLI 2.84.0. The upstream skill requires Node 22+. The Python requirement files intentionally contain no PyPI package pins. The Node lockfile is authoritative for Codex, Playwright Core, esbuild and React. Chrome is supplied by the workstation.

From the project root, use the commands below for a clean environment. Skip clone if the pinned checkout already exists. The upstream check refuses another revision or a changed skill.

```sh
uv sync --frozen
git clone "$OAW_REFERENCE_REPO" benchmark/upstream
git -C benchmark/upstream checkout --detach 329ed5c840fdba845880401ff4c1fe3394a7a8c9
cd benchmark/sol
npm ci --ignore-scripts
npm audit
node_modules/.bin/codex --version
cd ../..
```

The checked-in React fixture has an existing bundle. If rebuilding it for a new experiment, resolve React from this isolated package and record the new input hash. Keep the pinned fixtures unchanged for comparisons.

## Model and execution boundaries

Use an approved Azure CLI identity with inference access to the configured Azure OpenAI deployment. Run `az login` separately if required. Do not commit an API key. The benchmark uses the Responses endpoint in azure.toml. For another deployment, review the endpoint allowlist in paced.py and live.mjs as well. Global Standard may process data outside the resource region. Only use synthetic data here.

- invoke.sh runs the direct, isolated CLI smoke check using smoke.txt and an input.txt containing ready. It verifies that the child shell does not receive the credential. Codex uses fallback metadata for the custom deployment alias. This warning does not route to another provider.
- run.py stages a clean copy of one fixture and the exact upstream skill, pins their hashes, and invokes the project-local CLI with an ephemeral home, workspace-write sandbox and no approvals. Network operations that require a real loopback listener are verified separately. A workspace sandbox is not a tenant security boundary. Use isolated workers for enterprise code.
- paced.py keeps the Azure token in the Python process, gives Codex a random per-job loopback key, and forwards only Responses requests for the allowed deployment. It buffers SSE events to recognize rate refusals even on HTTP 200. It counts explicit backoff. No change to the deployment quota is needed. It does not benchmark time to first streamed token.
- The runner stops after 30 minutes per job or missing turn usage. It caps forwarded non-retried requests at 90 per job and retries each rate refusal at most five times. These are execution limits, not a currency cap. Each run consumes Azure quota. Monitor usage through the subscription. No other LLM subscription is necessary.
- Private per-job artifacts, provider event streams, temporary Chrome copies and Codex homes stay under ignored private/. Use an approved retention schedule. Do not publish raw logs or use real customer data. Sanitized results contain synthetic actions, test outputs and token counts.

Use a new numeric ID for every fresh repetition. The example below uses 4. Omit the site arguments to run all four in sequence. Existing run directories are never reused.

```sh
.venv/bin/python benchmark/sol/run.py 4 static react portal pair
.venv/bin/python benchmark/sol/verify.py static-4 react-4 portal-4 pair-4
cd benchmark/sol
for site in static react portal pair
do
  node browser.mjs "$site-4"
done
```

Inspect generated code before running its tests. verify.py starts the pinned upstream static server on an ephemeral loopback port. It tests generated suites, build consistency and scripted conformance, including the two paired sites individually. browser.mjs uses isolated copies, a real Chrome process and ports 8172 through 8175. The portal uses the fixture API. The pair uses the upstream scripted router with a dummy key. The direct action probes exercise runtime registration, schema checks and receipts. They cannot establish natural-language quality. Mutations happen only in disposable copies.

For separate inference checks use `node browser.mjs static-4 --live` and substitute each other case. This is additional paid inference. live.mjs translates the browser's Chat Completions messages to Azure Responses in the test runner. No credential enters a site. Programmatic consent and confirmation are for the synthetic scenario only. Each live case has a 20-call ceiling. A passing live test proves the workflow through the adapter, not the site's default provider.

Review the individual evidence and assertions before aggregating. Missing actions, timeouts, unexpected tool schemas and missing tests require manual triage. Each browser probe is tied to observed action names and field contracts. Adapt only the evaluator if a new output gives an equivalent action a different name. Preserve the original result and document changes.

For the recorded candidates, run `mutations.py react-3` and `mutations.py pair-3` with the project Python interpreter from this directory. The test-only `router_control.py` expects the exact portal-3 server policy. It changes a temporary copy. After all checks use `summarize.py 3` to refresh the [summary](results/summary-3.json). These diagnostics require the retained private candidate directories. New generations can differ and need their own control assertions.
