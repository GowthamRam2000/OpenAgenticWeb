# Open Agentic Web Challenge · evidence matrix

**Local Stage 1 result** — [scripted PASS](../studio/reports/final-conformance-scripted.txt) and [live PASS](../studio/reports/final-conformance-live.txt). The official checker ran with local-site allowances. The live log is from Sprint 14. **S2 remains open.** The [deployment kit](../deploy/README.md) generates HTTPS addresses. It does not establish public reachability or live router availability.

## Release and cost reconciliation

[Verified releases](../studio/releases) show 23/28 workflows. The [pinned baseline](../studio/reports/baseline-checksums.json) is 7/19 across Kanboard (4/12 → 11/12) and Datasette (3/7 → 6/7). RetailCheck has 6/9 and no baseline. Real Azure test tasks verified 23/23 at $0.0024 per verified task. Cumulative ledger spend was $1.342158 ($1.34 rounded). [Submission tests](../studio/tests/submission.test.mjs) read the private SQLite ledger in read-only mode, sum raw HTML and catalog-plus-response bytes (91.0% fleet reduction, Kanboard 13.4×) and add scenario steps (23 → 15). Local [AgentsReady evidence](../studio/reports/sprint5.md) records 100/100 and §6 tests 7/7.

## Phase 2 evidence

Five open protocols connect the review process. MCP exposes tools, A2A publishes agent skills, WebMCP runs browser actions, WWAW coordinates sites and AG-UI streams review events. [OpenAPI 3.1 and GitHub Actions](../studio/reports/sprint11.md) support integration and repeatable verification. We tested the workflow locally and measured discovery with an [agentsready.dev](https://agentsready.dev)-aligned audit. The [MIT bridge](../packages/wwaw-webmcp-bridge/README.md) supports Open Agentic Web / WWAW and Neuro SAN compatibility.

| Test | Observed result |
| --- | --- |
| [Codex drift recovery](../studio/reports/drift-repair.json) | RetailCheck lost one read after a selector changed. Codex restored it in 15.99 s MTTR for $0.08 rounded. The disposable patch stayed inactive. |
| [Safety containment](../studio/reports/safety-eval.json) | 6/6 checks passed, including three live Azure decisions. Drafts, permissions and peer boundaries held. |
| [Live GEO scans](../studio/reports/geo-uplift.json) | Datasette 34 → 93 and RetailCheck 40 → 97 on local public fixtures. Kanboard stayed protected. These scores measure discoverability. Search rankings were outside the test. |
| [Federation](../studio/reports/federation-bench.json) | 4 independent cross-origin peers returned six verified receipts in 73.6 ms parallel versus 147.3 ms sequential, one local run per mode. |
| [Signed peer receipts](../studio/server/signing.mjs) | Signing is now real. Each peer signs one Ed25519 receipt per run, chained by `previousHash`, and publishes its public key at `/.well-known/oaw-keys.json`; the hub signs pilot approvals. Flagship **Run replay** verifies the 4-receipt chain in the browser with WebCrypto (hub fallback at `/api/receipt-chain`) and only then shows "signed answers". Scope: the six bridge action receipts in the federation benchmark are hash-chained, not signed, so Studio still says "checked answers". Keys are local files on one machine, not an HSM or a public key directory; signatures prove which local key signed, not who operates the peer. |
| [Official local check](../studio/reports/final-conformance-live.txt) | PASS P2 page.model with HTTP 200, PASS P4 page.asks on charter refusal and PASS P5 page.partner on refused contact. |

## Entry requirements

Use the official rules and challenge page. Human declarations and external actions remain open until the entrant completes them. No software test substitutes for those declarations.

| Requirement | Implementation or evidence | Verification and remaining action |
| --- | --- | --- |
| Eligibility, location, conflicts, employee category, team authority | Rules §§3–4 | Entrant checks eligibility of all participants and appoints an authorized representative if applicable. |
| Register, accept terms, obtain tools, complete all form fields | [Entry copy](DEVPOST_SUBMISSION.md) | Join Devpost and submit before Jan 11, 2027 at 16:00 UTC. Otari feedback is optional. |
| Standard web app and submission-start specification | [Browser page](../studio/challenge/site/index.html), [network](../studio/challenge/network.mjs) | [Interop tests](../studio/tests/wwaw-interop.test.mjs). Compare the pinned December checker with the specification effective at opening before filing. |
| New or significantly updated work, distinct submissions | [Conversion](../studio/conversion), [evidence projection](../studio/challenge/project.mjs), [bridge](../packages/wwaw-webmcp-bridge) | Explain December additions including multi-origin verification and remediation. Confirm dates and originality against Git history. |
| Ownership, licenses, third-party APIs, data, privacy and permitted media | [Rights notice](ATTRIBUTION_AND_RIGHTS.md) | Confirm assignments, authorized use and sponsor license before publishing. Remove unauthorized marks, footage and music. |
| Public site URL, current browser, intended platform and consistency with demo | [Deployment](../deploy/README.md), [browser walkthrough](../studio/tests/pilot.mjs) | Open S2. Test anonymously in Chrome, enter the real URL and compare the recording with production. |
| Free, unrestricted judging access | [Hub server](../studio/challenge/server.mjs), [peer server](../studio/challenge/peer-server.mjs) | Keep all published origins and funded routing available through Jan 19, 2027 at 01:00 UTC. Confirm quotas and uptime. Ordinary browser hardware suffices. |
| Public network JSON and capabilities | [Artifact generator](../packages/wwaw-webmcp-bridge/index.mjs) | M1–M5, L1 and N1–N12 below, then repeat publicly. |
| Browser runtime and interactive UI | [Runtime copy](../studio/challenge/network.mjs), [page](../studio/challenge/site/page.js) | R1, P1–P3 and §6.2–§6.3. |
| Website actions and optional cross-site interaction | [Actions](../studio/challenge/site/site-actions.js), [consent](../studio/challenge/site/lab.js) | P3, P5 and §6.4–§6.7. |
| Optional visitor model and key settings | [Publisher gateway](../studio/challenge/server.mjs) | P6. No visitor BYOK interface. Local Admin is separate. |
| English description, features, testing instructions and translations | [Devpost draft](DEVPOST_SUBMISSION.md), [quickstart](../README.md) | English throughout. Verify all pasted links from a logged-out browser. |
| Entrant-led browser demonstration under two minutes, public YouTube link | [115-second script](DEVPOST_SUBMISSION.md) | Record personally, review rights, upload publicly and paste the URL. |
| At least one screenshot | [Flagship screenshot](../studio/reports/ui/flagship-wwaw.png) | Attach authorized image to the entry. |
| Optional community contribution | [MIT CLI and library](../packages/wwaw-webmcp-bridge/README.md) | [Bridge tests](../packages/wwaw-webmcp-bridge/tests/bridge.test.mjs). Supply an accessible repository link if sharing. |

## Official Stage 1 checks

The pinned checker implements these checks. The two status columns link to the exact saved log lines. INFO indicates a skipped or inapplicable exercise. R1 is diagnostic. The [local interop suite](../studio/tests/wwaw-interop.test.mjs) supplements the checker.

| ID | Assertion | Implementation | Checker module | Scripted | Live |
| --- | --- | --- | --- | --- | --- |
| S1 | site.url | [server](../studio/challenge/server.mjs) | [site_check](../benchmark/upstream/conformance/site_check.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L31) | [PASS](../studio/reports/final-conformance-live.txt#L35) |
| S2 | site.https | [network](../studio/challenge/network.mjs) | [site_check](../benchmark/upstream/conformance/site_check.mjs) | [WARN](../studio/reports/final-conformance-scripted.txt#L33) | [WARN](../studio/reports/final-conformance-live.txt#L37) |
| M1 | manifest.read | [generator](../packages/wwaw-webmcp-bridge/index.mjs) | [site_check](../benchmark/upstream/conformance/site_check.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L35) | [PASS](../studio/reports/final-conformance-live.txt#L39) |
| M2 | manifest.cors | [server](../studio/challenge/server.mjs) | [site_check](../benchmark/upstream/conformance/site_check.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L37) | [PASS](../studio/reports/final-conformance-live.txt#L41) |
| M3 | manifest.networks | [network](../studio/challenge/network.mjs) | [manifest_rules](../benchmark/upstream/conformance/manifest_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L39) | [PASS](../studio/reports/final-conformance-live.txt#L43) |
| M4 | manifest.router | [server](../studio/challenge/server.mjs) | [manifest_rules](../benchmark/upstream/conformance/manifest_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L41) | [PASS](../studio/reports/final-conformance-live.txt#L45) |
| M5 | manifest.peer_policy | [network](../studio/challenge/network.mjs) | [manifest_rules](../benchmark/upstream/conformance/manifest_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L43) | [PASS](../studio/reports/final-conformance-live.txt#L47) |
| L1 | links.read | [generator](../packages/wwaw-webmcp-bridge/index.mjs) | [site_check](../benchmark/upstream/conformance/site_check.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L45) | [PASS](../studio/reports/final-conformance-live.txt#L49) |
| N1 | network.read | [server](../studio/challenge/server.mjs) | [site_check](../benchmark/upstream/conformance/site_check.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L47) | [PASS](../studio/reports/final-conformance-live.txt#L51) |
| N2 | network.cors | [server](../studio/challenge/server.mjs) | [site_check](../benchmark/upstream/conformance/site_check.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L49) | [PASS](../studio/reports/final-conformance-live.txt#L53) |
| N3 | network.parse | [generator](../packages/wwaw-webmcp-bridge/index.mjs) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L51) | [PASS](../studio/reports/final-conformance-live.txt#L55) |
| N4 | network.data_only | [generator](../packages/wwaw-webmcp-bridge/index.mjs) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L53) | [PASS](../studio/reports/final-conformance-live.txt#L57) |
| N5 | network.agents | [network](../studio/challenge/network.mjs) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L55) | [PASS](../studio/reports/final-conformance-live.txt#L59) |
| N6 | network.front_agent | [network](../studio/challenge/network.mjs) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L57) | [PASS](../studio/reports/final-conformance-live.txt#L61) |
| N7 | network.model | [network](../studio/challenge/network.mjs) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L59) | [PASS](../studio/reports/final-conformance-live.txt#L63) |
| N8 | network.references | [network](../studio/challenge/network.mjs) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L61) | [PASS](../studio/reports/final-conformance-live.txt#L65) |
| N9 | network.peers | [network](../studio/challenge/network.mjs) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L64) | [PASS](../studio/reports/final-conformance-live.txt#L68) |
| N10 | network.grounded | [site-actions](../studio/challenge/site/site-actions.js) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L66) | [PASS](../studio/reports/final-conformance-live.txt#L70) |
| N11 | network.private_context | [network](../studio/challenge/network.mjs) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L68) | [PASS](../studio/reports/final-conformance-live.txt#L72) |
| N12 | network.coded_tools | [generator](../packages/wwaw-webmcp-bridge/index.mjs) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L70) | [PASS](../studio/reports/final-conformance-live.txt#L74) |
| F1 | files.secrets | [build](../studio/challenge/build.mjs) | [site_check](../benchmark/upstream/conformance/site_check.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L72) | [PASS](../studio/reports/final-conformance-live.txt#L76) |
| R1 | runtime.reference | [network](../studio/challenge/network.mjs) | [network_rules](../benchmark/upstream/conformance/network_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L74) | [PASS](../studio/reports/final-conformance-live.txt#L78) |
| P1 | page.runs | [page](../studio/challenge/site/page.js) | [page_rules](../benchmark/upstream/conformance/page_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L78) | [PASS](../studio/reports/final-conformance-live.txt#L82) |
| P2 | page.model | [server](../studio/challenge/server.mjs) | [page_rules](../benchmark/upstream/conformance/page_rules.mjs) | [INFO](../studio/reports/final-conformance-scripted.txt#L83) | [PASS](../studio/reports/final-conformance-live.txt#L87) |
| P3 | page.grounded | [site-actions](../studio/challenge/site/site-actions.js) | [page_rules](../benchmark/upstream/conformance/page_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L85) | [PASS](../studio/reports/final-conformance-live.txt#L89) |
| P4 | page.asks | [site-actions](../studio/challenge/site/site-actions.js) | [page_rules](../benchmark/upstream/conformance/page_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L88) | [PASS](../studio/reports/final-conformance-live.txt#L92) |
| P5 | page.partner | [lab](../studio/challenge/site/lab.js) | [page_rules](../benchmark/upstream/conformance/page_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L90) | [PASS](../studio/reports/final-conformance-live.txt#L94) |
| P6 | page.key | [server](../studio/challenge/server.mjs) | [page_rules](../benchmark/upstream/conformance/page_rules.mjs) | [PASS](../studio/reports/final-conformance-scripted.txt#L92) | [PASS](../studio/reports/final-conformance-live.txt#L96) |

N9 passed with the local exception. P2 received a real HTTP 200 only in the live check. P4 opened the irreversible charter dialog and sent nothing on refusal. P5 tested refusal, while the separate browser suite tested approval. P6 used publisher funding. The official checker exercised the coverage specialist, with the other specialists covered separately.

## WWAW MVP §6 demonstrations

The specification gives seven bullets. The IDs below follow their order. Each points to a named case in [wwaw-interop.test.mjs](../studio/tests/wwaw-interop.test.mjs). See [saved results](../studio/reports/sprint5.md). Stage 1 does not independently certify every demonstration.

| Demo | Code | Test and scope |
| --- | --- | --- |
| §6.1 Publish a multi-agent network | [Network](../studio/challenge/network.mjs), [generator](../packages/wwaw-webmcp-bridge/index.mjs) | §6.1 validates JSON-compatible HOCON, four hub agents, the governance peer’s two agents and CORS. S1 and N5 pass locally. HTTPS open. |
| §6.2 Browser and default router | [Page](../studio/challenge/site/page.js), [gateway](../studio/challenge/server.mjs) | §6.2 checks keyless fallback. §6.3 exercises routing. P1 and live P2 prove the local model path. |
| §6.3 Internal delegation and grounding | [Site actions](../studio/challenge/site/site-actions.js) | §6.3 routes to each specialist and checks the receipt. P3 confirms a candidate read. |
| §6.4 Consent and exact partner | [Lab](../studio/challenge/site/lab.js), [peer bridge](../studio/challenge/peer/bridge.html) | §6.4 checks approval before fetch and both reads. P5 proves refusal sends nothing. |
| §6.5 Router and key isolation | [Lab](../studio/challenge/site/lab.js), [peer actions](../studio/challenge/peer/site-actions.js) | §6.5 checks fixed caller routing and absence of test credentials. P6 covers the keyless case. |
| §6.6 Private context | [Allowlist](../studio/challenge/network.mjs), [lab](../studio/challenge/site/lab.js) | §6.6 permits only an explicitly shared reviewId once. N11 checks declarations. |
| §6.7 Visible rejection | [Rejection controls](../studio/challenge/site/lab.js) | §6.7 checks malformed network, cycle, invocation quota and denied origin. These are separate browser tests. |

Run the [local instructions](../studio/challenge/README.md) for scripted checks. Repeat against the published URL without local exemptions. Live checks require separately authorized model spend.
