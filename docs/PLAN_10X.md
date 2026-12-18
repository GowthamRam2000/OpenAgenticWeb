# Plan for 10x: from three demo apps to a running service

**Strategy plan · 18 December 2026.** Baseline: [APP_CONVERSION.md](APP_CONVERSION.md) governs scope and [ENTERPRISE_STRATEGY.md](ENTERPRISE_STRATEGY.md) sets commercial discipline. This plan keeps both and names each departure. Every number is tagged **measured** (with a repo pointer), **target** or **assumption**.

## 1 · Thesis

OpenAgenticWeb today is a convincing proof on three apps we chose ourselves. Its value is capped by supply (apps we can convert), reach (agents that can use the result) and duration (evidence is a snapshot). 10x means turning a one-time reviewed release into a service that converts apps we have never seen and keeps their AI jobs working on every change. Revenue and customers are at zero, so "10x" is undefined there; those get absolute targets.

| Metric | Today | 12-month target |
|---|---|---|
| Apps with a verified release | 3, all hand-picked (measured, [README](../README.md)) | 30: about 12 customer-owned, the rest unseen open-source apps kept as the public test set |
| AI jobs kept working by a running guard | 0 running; 23 enabled jobs as a static snapshot (measured) | 230 jobs rechecked on every change |
| Human hours per verified app | Unmeasured. [REPORT.md](../benchmark/sol/REPORT.md) states no human time baseline | Measure in 30 days, then cut 10x |
| Annual recurring revenue | $0 | $250k run-rate (target, not a 10x claim; the base case in §5 reaches $288k) |

The third metric decides the business. Model spend is already negligible: the whole ledger is $1.34 across 97 requests (measured, [final-budget.json](../studio/reports/final-budget.json)). Margin depends on people's hours, which nobody has counted.

## 2 · Where the ceiling is today

| # | Constraint | Evidence |
|---|---|---|
| 1 | **Intake never starts a conversion.** `/api/onboard/start` returns `started: false`, `approved-for-manual-conversion`; `eligible` requires a pre-reviewed local profile at a pinned revision | [onboard-api.mjs](../studio/server/onboard-api.mjs) |
| 2 | **Narrow executor.** The generic recipe supports Python (`uv pip install -e .`) and Node with a SQLite or JSON seed, public GitHub only. Kanboard (PHP, login) runs on a hand-written profile and a separate `LEGACY` prompt | [onboard.py](../studio/conversion/onboard.py), [recipe.py](../studio/conversion/recipe.py), [discover.py](../studio/conversion/discover.py), [kanboard.json](../studio/projects/kanboard.json) |
| 3 | **No stock agent client has been shown calling the tools.** In one probe, default Chrome 159 exposed no WebMCP registration; the CI check needs experimental flags. The MCP endpoint exposes review data (`fleet_overview`, `inspect_application`…), not the converted app's jobs | [webmcp-probe.json](../benchmark/sol/results/webmcp-probe.json), [verify.yml](../studio/server/verify.yml), [mcp.mjs](../studio/server/mcp.mjs) |
| 4 | **Evidence is thin and local.** Drift is one class rename replayed from a saved repair that cannot be promoted. Federation is one loopback run per mode. Safety is six checks. S2 (public HTTPS) is open | [drift-repair.json](../studio/reports/drift-repair.json), [ARCHITECTURE_STATE_MAP.md](ARCHITECTURE_STATE_MAP.md) §Remaining release gates |
| 5 | **Nothing runs continuously.** No scheduler, no GitHub integration beyond a downloadable ZIP, no production telemetry. Outcomes are modeled ($65/hour, bytes ÷ 4) | [pr-kit.mjs](../studio/server/pr-kit.mjs), ARCHITECTURE_STATE_MAP §Safety, drift and discoverability |
| 6 | **Throughput is throttled.** 74% of benchmark conversion time was rate-limit backoff (79 refusals). Spend is hard-capped at $10 globally and live inference is off | [REPORT.md](../benchmark/sol/REPORT.md), [budget.mjs](../studio/server/budget.mjs) line 31 |
| 7 | **Single-tenant, local.** One SQLite ledger, loopback Basic-auth admin, no accounts, no per-customer isolation | [admin.mjs](../studio/server/admin.mjs), [budget.sql](../studio/server/budget.sql) |
| 8 | **Headline numbers are narrower than they read.** 91% is bytes, not tokens. $0.0024 per task excludes conversion and review. 23/23 counts attempted tasks on test records. The 7/19 baseline covers two apps | [COMPLIANCE_MATRIX.md](COMPLIANCE_MATRIX.md) |

## 3 · The bets, ranked

Ranked by dependency: bets 1 and 2 gate everything else. Effort is one builder's weeks (assumption).

### Bet 1 · Open intake: convert a repo we have never seen

| | |
|---|---|
| What | Paste a repo, get a verified release or an honest stage-by-stage refusal. Add PHP and container recipes, authenticated apps, private repos through a customer-run runner. Unseen code is installed and launched only inside a network-restricted container or VM; today's recipe runs it on the host |
| Why it multiplies | Every other number is a product of app count. Supply moves from "apps we prepared" to "apps anyone submits" |
| Who pays | Platform engineering lead with dozens of internal apps; pays when app two costs less than a team with Codex alone (APP_CONVERSION gate) |
| Rests on | Measured: `discover.py` uses a prompt "without target-specific hints" and produced the Datasette and RetailCheck recipes (`studio/releases/*/recipe.json`). Assumption: this generalizes beyond two apps |
| First proof | 20 unseen open-source apps (10 Python, 10 Node), fixed prompt, no edits. Record the funnel: discover → install → launch → checks pass, plus cost and human minutes. Up to 60 runs with two revisions. Saved conversions used 137k–460k tokens each (measured, `usage.json`); no per-conversion dollar figure was saved, so $10–30 is an assumption. $6.66 remains under a $10 hard cap: the owner must approve spend and raise the cap first |
| Kill | Under 30% reach a verified release unaided after two prompt revisions → price as a service, per the memo |
| Effort | 2 weeks for the sandbox and experiment; 6–8 for PHP, containers and login |

### Bet 2 · Reach: a server-side lane for agents that exist today

| | |
|---|---|
| What | Serve each release's approved read and draft jobs over MCP and OpenAPI from a governed session, with the same policy switches and receipts. WebMCP stays as the in-browser lane |
| Why it multiplies | Usable agents today is roughly zero (ceiling 3). Value = jobs × agents that can call them; this moves the second factor off zero |
| Who pays | The workflow owner who wants staff assistants to use the app this quarter, not when browsers ship WebMCP |
| Rests on | Measured: MCP and OpenAPI plumbing exists in `mcp.mjs` and `openapi.mjs`. Assumption: the DOM-bound tools can run in a headless per-user session without weakening RBAC |
| First proof | One Datasette read and one Kanboard draft called from two stock MCP clients, RBAC denial preserved, receipt recorded. 1 week |
| Kill | Session delegation cannot preserve per-user permissions without storing credentials → keep WebMCP-only and sell evidence, not runtime |
| Effort | 3–4 weeks |

### Bet 3 · Drift Guard: the release as a running service

| | |
|---|---|
| What | A GitHub App (then GitLab) that reruns affected jobs on every pull request, opens a repair PR when one breaks, and disables the tool if no repair verifies |
| Why it multiplies | Converts a one-time fee into recurring revenue and compounds evidence: each handled change is a data point for renewal and for the pattern library the memo calls the moat |
| Who pays | Whoever owns the pilot after week six; the alternative is an agent that silently fails |
| Rests on | Measured: one repair, 15.99 s, $0.08. Assumption: real UI churn breaks tools often enough to matter and repairs verify at a useful rate |
| First proof | Free of model cost until repair. The three source checkouts hold one commit each, so fetch history and replay up to 200 upstream template commits per app, count breaks. Then repair a sample of 20 (assumption: about $2) |
| Kill | Fewer than 1 break per 100 UI commits (nothing to sell) or under 70% of repairs verify unaided |
| Effort | 2 weeks for replay; 4–6 for the App |

### Bet 4 · Assurance pack: evidence a risk team can sign

| | |
|---|---|
| What | One exportable, independently verifiable bundle per release: digests, peer receipts, safety results, permission log, rollback proof, mapped to the customer's own control list. Extend safety from 6 checks to a maintained suite |
| Why it multiplies | Removes the security-review stall we expect on every enterprise deal (assumption), and makes second opinions a reason to pay rather than a demo |
| Who pays | CISO or risk owner co-signs the budget; the insurer angle is speculative (assumption, untested) |
| Rests on | Measured: digest-bound releases, hash-chained charters, 4-peer replay. Gap: a grep of `studio/challenge`, `studio/server` and the bridge shows no key-based signing, so receipts are digest-checked, not signed. Add signing before using that word with a risk team |
| First proof | Hand the current Kanboard bundle to three security reviewers; ask what blocks approval. No build |
| Kill | Reviewers ask for a pen test or SOC 2 instead and ignore the bundle |
| Effort | 1 week interviews; 3–4 to build |

### Bet 5 · Free scan and partner kit: distribution

| | |
|---|---|
| What | Public AI search score for any URL with fix files, a shareable result, and a partner licence for agencies to run conversions with the setup kit |
| Why it multiplies | Customer acquisition otherwise scales with founder hours (assumption). The memo already allows a "limited public diagnostic"; this stays inside that |
| Who pays | Nobody for the scan. Agencies pay for the kit (assumption) |
| Rests on | Measured: scorer, URL reader with destination limits, fix-file ZIP exist. Assumption: scan users own apps worth converting |
| First proof | Add a rate-limited scan route to the public Flagship server (Studio must never be served publicly, per `deploy/README.md`). Post it in three developer communities; two weeks; track scan → repo submitted |
| Kill | Under 2% of scans submit a repo after two weeks or 500 scans, whichever comes first |
| Effort | 2 weeks |

### Bet 6 · Directory and agent traffic analytics (gated, lowest rank)

| | |
|---|---|
| What | A public directory of verified agent-ready apps and per-job reporting of which agents used which jobs |
| Why it multiplies | Only if it becomes two-sided: each listed app draws agent builders, each builder draws apps. Unproven |
| Who pays | App owners for placement and usage reports (assumption). This departs from the memo ("never price per crawler hit"; platforms own discovery) |
| Rests on | Nothing measured. Needs supply from bets 1–3 |
| First proof | Add a per-job call log to the bet 2 lane and show it to both pilot customers; no directory build. 1 week, after day 90 |
| Kill | Neither customer asks for it again or offers budget; or fewer than 30 live apps at day 365 |
| Effort | 1 week before the gate; unknown after |

## 4 · Roadmap

| Horizon | Measurable milestones | Outcome unlocked |
|---|---|---|
| **30 days** (17 Jan) | Headline: intake funnel on 20 unseen repos published, with human minutes per app. Also: challenge submitted and S2 closed (deadline 11 Jan); drift replay published; three security-reviewer interviews. One builder cannot do all four: cut interviews first, then drift replay; never the challenge or the funnel | Go/kill on bet 1 with a real denominator; first honest hours-per-app figure |
| **90 days** | Intake verified rate ≥ 50% on Python/Node. Server-side lane live with 2 stock clients. Drift Guard App on our own 3 apps. 2 paid pilots signed | First revenue; proof the release keeps working unattended |
| **180 days** | PHP, containers, login and private-repo runner. 10 apps verified, ≥ 5 customer-owned. 1 pilot converted to annual. Assurance pack accepted by one customer risk team | Recurring revenue; second app onboarded at lower hours than the first |
| **365 days** | 30 apps, 230 guarded jobs, 6 annual customers, 1 partner onboarding a client unaided. Bet 6 gate reviewed | $250k run-rate (target); evidence for or against a platform |

## 5 · Business model and numbers

**Buyer.** Platform engineering lead at a company with 20+ internal or customer-facing web apps and a stalled AI pilot; workflow owner co-sponsors; risk owner approves. The memo's distributor remains the first commercial case.

**Pricing hypothesis (all assumptions; first two figures from the memo).** Free scan. Fixed $7,500 six-week pilot pack for one app, credited to subscription. $36,000 a year for the first guarded app; $12,000 for each additional app. Self-hosted runner and retention controls priced separately. Unit is the guarded app, never calls or crawler hits.

**Bottom-up, 12 months (every input an assumption).**

| Step | Base | Low |
|---|---|---|
| Scans plus founder and partner outreach | 2,000 | 1,000 |
| → qualified call | 3% → 60 | 2% → 20 |
| Call → paid pilot | 20% → 12 | 15% → 3 |
| Pilot → annual | 50% → 6 | 33% → 1 |
| Additional apps per customer | 1 | 0 |
| Exit run-rate | 6 × ($36k + $12k) = **$288k** | **$36k** |
| Pilot cash | $90k | $22.5k |

The funnel leans on bet 5, whose audience may not be the buyer; if the scan fails its kill test, the 60 calls must come from founder-led outreach.

**Cost check.** At the memo's 75% margin, $36k allows $9k of delivery a year. At an assumed $100 loaded hour that is 90 hours per customer-year. If measured hours per app exceed about 40, reprice or stop. This is why hours per app is a headline metric. No market-size figure is cited; none here is verified.

## 6 · Risks and what would make this wrong

- **Open intake runs untrusted code.** A hostile repo can attack the host or steer the model. The sandbox in bet 1 is a precondition, not a feature.
- **Conversion does not generalize.** Three apps, one needing a hand-written profile, is weak evidence. Bet 1's funnel settles it in two weeks.
- **Agents never arrive in the browser.** If WebMCP stalls and the server lane fails its permission test, the product is an audit tool; sell bets 4 and 5 only.
- **Drift is rare or CI already catches it.** The memo's own substitute test (upstream skill plus CI, Datadog) applies; the replay must compare against plain generated tests.
- **Read and draft tiers are too shallow to pay for.** People keep every submit, so savings may be small. Measure completed-task time on a real pilot before any savings claim.
- **A platform ships this natively** (framework, browser or host). The durable parts are independent evidence and cross-stack maintenance.
- **Sending customer source to a model blocks deals.** The customer-run runner moves from day 180 to day 90 if the first two pilots raise it.
- **This plan funds a platform the memo said to delay.** It does not until the 30-day experiments pass; each is a measurement, not a build.

## Build status · 18 December 2026

Built in the working tree; no paid model call was made and the ledger still reads $1.342158 spent.

| Bet | Built | Measured result |
|---|---|---|
| 1 · Open intake | `conversion/intake.py` with a network-restricted container sandbox; `/api/onboard/start` opens a per-job budget for an unseen repo and reports stages at `/api/onboard/status/<id>`. Live discovery runs only with a job id, and every model request reserves against that job | Static funnel on the 20-repo set: **20 cloned, 13 static-eligible** (10 of 10 Python, 3 of 10 Node), 0 installed or launched, because a recipe needs paid discovery and no spend is approved ([intake-funnel.json](../studio/reports/intake-funnel.json)). Human minutes not yet recorded |
| 2 · Server lane | MCP and OpenAPI job lane on every Studio port; pages limited to each job's recorded screens; hash-chained call log readable only when signed in | Datasette read and Kanboard draft from two MCP clients and OpenAPI; RBAC denial matches WebMCP (`tests/job-lane.test.mjs`) |
| 3 · Drift Guard | Upstream replay; guard that runs pull requests in the sandbox or refuses with `sandbox-required` | **86 commits replayed** of 400 selected UI commits (314 did not apply), **2 tool breaks, 1 tool-only** (the other also lost content and plain tests caught it) ([drift-history.json](../studio/reports/drift-history.json)). The Bet 3 kill test is not settled: it depends on the denominator |
| 4 · Assurance pack | Ed25519 peer receipts and signed approvals; `/api/assurance(.zip)`; offline `tools/verify-assurance.mjs` | Flagship replay verifies 4 signed peer receipts in the browser. Reviewer interviews not started |
| 6 · Throughput | `benchmark/sol/paced.py` schedules under the rate limit | Pacing **removes refusals but not quota**: in simulation, 29 refusals drop to 0, but elapsed time stays bound by the token and request quota |

## 7 · Next 10 actions in this repo

1. `deploy/publish.sh`, `deploy/README.md`: publish hub and peer, rerun the checker, close S2 before 11 January.
2. `studio/server/onboard-api.mjs`, `studio/conversion/recipe.py`: make `/api/onboard/start` queue `conversion/onboard.py` for an unreviewed public repo, with install and launch inside a network-restricted container, behind the admin gate and `maxUsd`, returning a job ID.
3. `studio/conversion/onboard.py`, `discover.py`: write a per-stage outcome and failure reason for every run to `studio/reports/intake-funnel.json`.
4. `studio/server/budget.mjs`: replace the global `Math.min(value, env, 10)` cap with per-job ceilings under an owner-set total (needed before action 5).
5. New `studio/conversion/intake-set.json` and a small driver beside `onboard.py`: 20 unseen repos at pinned revisions with a human-minutes field. (`benchmark/sol/run.py` drives the upstream-skill benchmark, not this pipeline.)
6. `benchmark/sol/paced.py`: cut backoff share by scheduling under the rate limit instead of retrying after refusals; report backoff per run.
7. `studio/server/drift.mjs`, new `studio/tests/drift-history.mjs`: replay upstream template commits against each release and write `studio/reports/drift-history.json`.
8. `studio/server/verify.yml`, `pr-kit.mjs`: on failure, attach the failing job and proposed repair to the pull request instead of only failing.
9. `studio/server/mcp.mjs`, `openapi.mjs`: add per-release job tools (one Datasette read first) with policy check and receipt.
10. `studio/conversion/recipe.py`: add a PHP/Composer runtime and fold Kanboard's hand-written profile into the generic recipe, removing the `LEGACY` prompt path.
