# Can the upstream agentify-website skill maintain an enterprise website?

**Experiment • 16 December 2026.** We asked Codex CLI 0.178.0 with Azure GPT-6.2 Sol (2026-11-17, deployment oaw-sol) to apply the unchanged upstream skill to four synthetic cases. The paired case produces two websites. This is a first-pass engineering benchmark. No platform code was built.

**Verdict.** The skill produced usable first versions in all four cases. All 52 generated tests passed. Four of five sites passed upstream scripted conformance. All four live journeys passed through the Azure adapter. The clearest remaining risk is what a buyer can rely on after something changes.

| Case | Conversion | Included rate waits | Generated tests | Scripted sites passed | Live Azure evidence |
|---|---:|---:|---:|---:|---|
| Corporate content | 349.4 s | 240 s | 7/7 | 1/1 | [Cited terms and avoided an unsupported warranty](results/static-3.live.json) |
| React commerce | 392.4 s | 281 s | 5/5 | 1/1 | [Updated cart to three units](results/react-3.live.json) |
| Authenticated portal | 650.5 s | 477 s | 22/22 | 0/1 | [One confirmed request for quotation](results/portal-3.live.json) |
| Buyer and supplier | 741.8 s | 582 s | 18/18 | 2/2 | [Obtained public minimum after consent](results/pair-3.live.json) |

[Measured results](results/summary-3.json) cover 35m 34s of serial conversion, including 26m 20s of backoff across 79 rate refusals (74% of elapsed time). Input totaled 3,864,617 tokens including 3,580,164 cached. Output totaled 57,477 tokens. Live journeys used another 17,978 tokens across 13 requests. No monetary estimate was made without verified rates. The live checks used a test adapter and automated user interaction. Default production routing remains unproven.

## Measurement boundaries

- Serial execution, isolated working directories, new Codex home per candidate. Skills, original source and runtimes compared by SHA-256 content. The skill's optional confirmation checkpoint was preauthorized with explicit sharing rules. The worker could edit its output. We did not feed it the acceptance tests.
- An initial direct static attempt ended after 21.3 seconds on a rate limit. A second infrastructure trial ended after 55.3 seconds because Azure returned a rate-limit event inside an HTTP 200 stream. Neither is scored as a skill failure. Run ID 3 uses the same pacing implementation for every case and a fresh starting site. The ID does not imply three successful replicates.
- Azure capacity remained at 100. The relay retries only provider rate refusals and records waits. Timing includes the CLI, tools, generation and waits. Backoff is part of elapsed time. Elapsed minus backoff still includes other overhead. Token totals count repeated context including cached input. Separate smoke, abandoned attempts and live browser inference are excluded.
- The generator sandbox restricts network use. The independent verifier serves loopback copies and runs the upstream checker in Chrome with scripted inference. A controlled browser test uses actual runtime actions. A separate live test uses a transport adapter and synthetic prompts. The three layers answer different questions.
- One completed candidate per case, no human time baseline and no production customers. No model ranking, p95 latency, causal revenue uplift or production reliability estimate follows from this study.

## What changed when we tested the business behavior?

### A. Corporate content

The static assistant had separate read actions with source links. It read the current page from its DOM and fetched the other page as needed. A change from 30 days to 14 on the linked page was immediately visible. Changing the same-day cutoff from 14:00 to 12:00 on the server left the open tab reporting 14:00. Reloading corrected it. Removing return terms did not revive the previous value.

**Implication.** Check freshness at the point where a buyer relies on a promise. Identify the record revision and timestamp that supplied it. A blanket recrawl would miss the open-tab distinction. [Chrome evidence](results/static-3.browser.json)

### B. React commerce

The agent saw a manual addition, updated the visible cart to three units for USD 60, rejected quantity 21 and observed a manual clear. A new bundle at USD 25 left the open tab on USD 20. Reloading produced USD 75 for three. This fixture has no checkout, so we cannot infer that a payment would use an old price.

We renamed the exported quantity setter everywhere inside the store while leaving its consumers unchanged. Manual Add still worked. The network build passed, the generated test suite caught the missing import and Chrome failed P1. [Browser evidence](results/react-3.browser.json) · [Changed build](results/react-3-mutant.checks.json) · [Checker diagnostics](results/react-3-mutant.conformance.log)

**Implication.** Run both existing checks in CI. Review generated UI changes too. Codex added a manual quantity selector to the site. A publisher may need a policy on changing the original page.

### C. Authenticated RFQ

The generated integration kept sign-in manual and shared no account action over the bridge. It required the expected minimum and rechecked it before committing. The action probe simulated an API minimum revision to 500. It rejected a stale approval and quantities 400 and 499, and accepted 500 and 501. Session expiry and cancellation prevented writes.

A refused sign-in check carried an execution status of succeeded and business result ok=false. Two explicitly approved calls replayed through the registry with the same invocation ID produced two distinct IDs. This does not show that double-clicking the normal UI creates duplicates. The underlying synthetic server has no deduplication contract. When the test intercepted a real accepted response and dropped it, the client reported unknown without an immediate retry. [Transaction evidence](results/portal-3.browser.json)

**Implication.** Enforce an idempotency key and payload binding in the owner API, provide lookup by key and count confirmed server results. Separate refused, unknown and accepted outcomes in reporting.

**Why the checker failed while live inference passed.** The generated portal permitted a local model endpoint on port 11434. The upstream scripted router attempted to reach a simulated provider blocked by the page's content security policy. M4 and P1 failed. Allowing that one simulated origin in a disposable copy cleared the checker. The live adapter separately intercepted the permitted route. Neither changes the baseline score. Specify approved inference routes before generation and test them under the deployed policy. Keep the production allowlist narrow. [Original check](results/portal-3.conformance.log) · [Diagnostic control](results/portal-3-csp-control.checks.json)

### D. Buyer and supplier

The live buyer checked a need for 400 units against a public minimum of 100 and distinguished eligibility from availability. In separate scripted browser trials, asking to send private quantity or declining contact caused zero peer requests. Approval enabled a public read. A new minimum of 500 reached the buyer without rebuilding. After withdrawal the supplier no longer exposed the action. This is correct enforcement and a lost capability. Show the buyer that eligibility is unknown and offer an approved human handoff. Never restore a revoked permission automatically. [Consent and change evidence](results/pair-3.browser.json)

Changing the trusted buyer port on a supplier copy left its individual build and scripted conformance green. Its own generated tests caught the origin change. This is evidence for retaining those tests. An enterprise still needs a separate record of which buyers depend on which capabilities and what to do when an intentional policy change breaks one. [Changed supplier](results/pair-3-mutant.checks.json)

## Investment decision

Keep the upstream converter for the next study. First test whether a distributor loses qualified inquiries when agents and business systems disagree. For each affected promise, trace its authoritative revision, inspect what an existing tab and a fresh visitor can see, check the buyer's current permission, and reconcile the request against the seller's ledger. Compare the same process using only the site's generated tests and upstream checker. Measure additional incidents found, review minutes and accepted requests recovered.

The fixture experiment demonstrates failure mechanisms. It leaves their frequency, commercial impact and cheapest remedy open. Test an ordinary backend fix and better CI alongside a new product. If those solve the recurring problems at lower cost, recommend them. A public crawler discovery or ranking benefit has not been demonstrated.
