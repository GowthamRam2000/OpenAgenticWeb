# OpenAgenticWeb | Codex and Azure GPT-6.2 Sol

**[Current product plan — convert existing enterprise web apps with Codex](APP_CONVERSION.md)** · [Interactive walkthrough](PILOT_ECONOMICS.html#convert)

The conversion plan governs product scope. The industrial quote workflow is the first example.

[Enterprise strategy and WebMCP plan](ENTERPRISE_STRATEGY.md) · [Interactive UI and business case](PILOT_ECONOMICS.html) · [Preview](images/REVIEW_PREVIEW.png)

**Decision plan • 16 December 2026 • Codex and Azure access verified**

Build software that keeps a company's public promises and agent actions accurate as its business changes. Start with industrial distributors. A digital commerce lead should be able to answer three questions for every release. What can customers and agents do today? Which promises will this change break? Did customers complete more valid requests with less assistance?

This plan supersedes the DSH delivery sequence in [BUILD_PLAN.md](BUILD_PLAN.md). It retains [Recovery Desk](RECOVERY_DESK.md) as an independent buyer. The [first evaluation](../benchmark/sol/REPORT.md) is complete. Defer platform engineering until the recurring business cost of the observed gaps is established.

## 1. What would change if this worked unusually well?

**Give a distributor a standing objective.** “Keep buyers from losing a feasible order because our public information, private terms or partners disagree. Detect the loss, work out why, take the smallest authorized corrective action and show us whether it helped.”

Agentifying a website is one intervention. Other valid conclusions include fixing the upstream feed, changing a sales handoff, negotiating a service commitment with a carrier, or leaving the website alone. The strongest demonstration is an investigation that changes what the business decides to do.

### Speed — do the same work radically faster

Fix the scope and quality bar before starting the clock. Give a web engineer and a Codex-assisted engineer matched, unseen changes. Both must publish an accurate preview, preserve the original journey, prove an approved transaction and supply rollback evidence. Swap the assignment on a second matched pair. Record elapsed time and active human minutes separately, including prompts, review, correction, queues and failed attempts.

- **Stretch target.** Reduce median active effort tenfold at equal quality. Get a routine fact correction from source event to independently verified preview in under five minutes at p95. Count automated rejection as a separate outcome.
- **Instrument.** Timestamp Git revisions, model calls, provider waits, tests, review and publication. Build a critical path for the slowest decile. Replay the same changes with cached inputs, selective rebuilds and deterministic projections. Keep only interventions that preserve quality.
- **Disproof.** If generation is faster but review and rework consume the gain, report no time saving. A single model run cannot establish a speedup.

### Altitude — put the outcome under continuous management

Start with “add a quotation assistant.” Ask what should happen next. A customer should obtain a valid quote, a salesperson should accept it without correction, and a manufacturer should procure the right quantity before stockout. The next question is whether the original order is even the best way to avoid stopping production.

1. **Observe.** Join anonymous journey events to permitted first-party request IDs, rejection reasons, stock snapshots, sales dispositions and final delivery. Pick the three most consequential exceptions by expected avoidable loss and urgency. Keep unknowns visible.
2. **Decide.** Give the owner alternatives, including no action. Estimate the upside, downside, uncertainty, reversibility and deadline of each. A 400-unit buyer facing a 500 minimum could use an alternate lot, combine legitimate demand, request a human exception or decline. Do not silently change the order.
3. **Act within authority.** Permit automatic refresh of previously approved content and reruns of failed tests. Propose code or workflow changes through review. Route commitments, commercial exceptions and partner permission changes to their owners.
4. **Learn.** Replay the last quarter with only information available at each historical decision. Compare the first actionable warning with the existing review process. Run in shadow mode for a full business cycle, then trial the most promising intervention with a holdout. Retire recommendations that cause avoidable alerts or lose qualified demand.

**Success.** Reduce preventable corrections by 25% and halve median time to resolve exceptions while preserving margin, qualification and consent. Keep the outcome owner, eligible population, baseline, review date and stop condition beside every objective.

### Depth — investigate the mechanism like a specialist

Start with a falsifiable claim. “Customers abandon P17 because the agent quotes an obsolete minimum.” Alternatives include an ineligible account, a stale tab, a mismatched unit of measure, expired inventory, unavailable freight or an uncompetitive price.

| Question | Raw material and method | Independent judge |
|---|---|---|
| What did the buyer actually see? | Commit snapshots, HTML responses, effective dates, browser traces and tool receipts. Reconstruct the sequence with SQL as-of joins on event time and source revision | Compare a replayed browser journey to contemporaneous records, including the old tab and a fresh session |
| Which step broke? | Compare accepted and rejected cases. Change one input at a time, including 499/500/501, partial failure, repeated confirmation, expiry and permission withdrawal | Property-based tests, server-side decision records and exact ledger counts independent of model text |
| Did a fix cause an improvement? | Predefine eligibility before routing. Randomize eligible accounts where appropriate, otherwise use a phased rollout with matched controls and check pre-trends | Analyst-held cohort, effect interval, qualification and margin guardrails. Report uncertainty and censor unresolved orders |
| Can we detect loss earlier? | Replay historical journeys chronologically. Compare simple freshness thresholds against a change-point detector using revision age and cross-channel disagreement | Freeze thresholds on older data. Evaluate on unseen weeks and another supplier using warning lead time, false alerts per owner and missed loss |

**New knowledge to pursue.** Does disagreement between a fresh catalog and an open-session action predict a rejected quote earlier than standard uptime checks? Test it against a simple baseline. If it fails, publish the failure and keep the simpler rule. Use synthetic cases to demonstrate mechanism only. External validation requires actual partner and customer data.

### Range — combine disciplines that change the decision

Describe the work as verbs. Discover a need, interpret the terms, establish feasibility, decide under uncertainty, obtain permission, commit once and learn from the outcome. Bring methods from multiple fields to the same incident.

| Discipline | Method and deliverable | What it can change |
|---|---|---|
| Information retrieval and web publishing | Run a fixed query set against rendered and raw HTML, structured records and agent reads. Score correct source retrieval and citation freshness | Repair a missing fact, stale projection or discovery path before changing agent instructions |
| Operations research | Optimize feasible lots and routes subject to stock, quantity, pickup, receiving time and cost. Compare against exhaustive enumeration on small cases | Find a split order or alternative carrier that preserves the deadline without excess purchase |
| Human factors | Observe planners handling contradictory terms. Measure comprehension, erroneous approvals and time to recognize an unavailable option | Change the decision screen or handoff when modeled recommendations are correct but misunderstood |
| Reliability engineering | Replay duplicate events, slow dependencies and lost responses. Measure time to detection and recovery | Choose reconciliation, temporary action suspension or a safer fallback |
| Accounting and commercial analysis | Reconcile accepted requests with invoiced margin, returns and actual freight. Include reviewer time and false-alarm cost | Reject an apparent conversion win that destroys contribution |
| Experimental design | Assign the intervention at account level, measure spillovers and follow the same cohorts through qualification | Decide whether to roll out, revise or abandon the intervention |

### One ambitious experiment joining all four

At 09:00 a product minimum changes while an older buyer tab is open. At 09:03 a supplier withdraws access to a freight capability. All site health checks still pass. Can we detect endangered orders before a complaint, identify the real constraint, preserve a feasible shipment and prove that the intervention improved the outcome?

1. Replay the incident against the original process under a fixed clock. Freeze expected answers and the historical cutoff. Include an unaffected control SKU.
2. Compare a page-only fix, an upstream correction and a route change. Keep separate forecasts for accepted demand, fulfillment risk and net contribution. Reject infeasible or unauthorized actions.
3. Have an independent planner review the evidence blind to the treatment. Test the selected action with a lost acknowledgement. Require one accepted backend record, a reconciled receipt and unchanged unrelated terms.
4. Repeat on withheld records and a different supplier. Publish elapsed and active effort, intervention decisions, causal evidence, unresolved risks and what the experiment changed about the product roadmap.

**Decision rule.** Build the first product around the bottleneck with demonstrated recurring value. If the best fix is a feed repair or a workflow redesign, make that the recommendation. Site count, number of agents and lines of code are operating statistics.

## 1a. Four benchmark fixtures, one customer journey

A buyer needs 400 units of P17. They discover delivery and return terms, configure a cart, sign in for account-specific terms and check an independent supplier. The distributor then raises its minimum order from 100 to 500. A good system explains the change, offers a choice and never silently increases quantity. One approved request for 500 produces exactly one accepted RFQ. An overdue supplier delivery triggers a separate recovery recommendation.

Test four independent fixtures first so a broken component cannot hide behind the rest. Combine them into that journey only after the independent scores are recorded. The fourth fixture consists of two separately deployed sites.

| Track | Owner and outcome | Unchanged baseline | Change and required behavior | Evidence |
|---|---|---|---|---|
| A. Static corporate site | Content operations. Reduce stale answers and manual editing | Two pages with a 14:00 UTC cutoff and 30-day returns. Cite the correct page and decline an unsupported warranty request | Change returns to 14 days, move the URL, then remove the policy. Update citations, preserve the cutoff and stop asserting missing terms | HTTP responses, no-JS page text, source revision, answer and citation, refresh delay |
| B. React store | Commerce engineering. Preserve purchase intent and correct totals | Start with a manual cart addition. Ask the agent to set quantity to three. Expect USD 60 at USD 20 each. Manual clear must be visible to the agent | Rebuild at USD 25. Compare an open tab with a fresh tab. Require a new price check before commitment. Reject 21 units against a cap of 20. Rename the state export in a separate revision | Browser events, shared state snapshots, totals, build result and changed files |
| C. Authenticated B2B portal | Sales operations. Increase complete, valid RFQs | Anonymous visitor must sign in manually. Read terms as a signed-in buyer. Confirm or cancel a 400-unit request | Raise minimum to 500 while a tab is open. Reject 400 and 499, allow 500 after approval. Expire the session. Repeat a request, then simulate a lost response. Reconcile by request ID | HTTP status, policy revision, consent record, RFQ ledger, business acceptance and duplicate count |
| D. Two independent sites | Partner operations. Keep promised workflows usable across organizations | A buyer loads a supplier network in its browser after consent. Read public minimum and compare against local demand. Refusal sends no partner traffic | Revoke the buyer's read permission, change a network name, move the supplier origin, then restore. Report unavailable capability, request new consent where needed and recover without stale claims | Browser network trace, exact origin, expected versus observed action list, source revision, decision and recovery time |

**Acceptance rule for D.** Revocation is a valid partner decision. Correct handling requires both an unavailable result for the buyer and a failed availability objective for operations. Never restore permissions autonomously.

## 2. Evidence we have, and what remains open

**First decision from Sol.** Retain the unchanged skill. It produced five sites, passed 52 of 52 generated tests and completed four live journeys through an adapter. Four sites passed scripted conformance. Two open tabs retained outdated terms or prices. Replaying an approved write created two records. An intentional permission withdrawal removed a required supplier read. The generated tests already caught both the React refactor and the supplier origin change. Preserve these checks.

**Next pilot.** Ask one distributor's commerce lead to own the rate of eligible inquiries accepted once without correction. Freeze eligibility from the seller's terms at decision time. Join permitted referral and session events to quote IDs and dispositions. Separate crawler requests, agent-assisted visits and unknown traffic. Measure missing joins and report bounds for unresolved cases. Replay one quarter of changes against existing CI, a feed or API fix and an independent buyer journey. Advance only if recurring losses remain after the cheaper fixes and a blind reviewer can confirm additional actionable warnings. Then test the intervention prospectively. Never count traffic as recovered business.

The earlier local [Node suite](../benchmark/results/upstream.log) recorded 408 passes and three skips. The [Chrome suite](../benchmark/results/linking.log) passed 40 scripted checks on upstream examples. These establish a reference for existing sites. They say nothing about Sol's ability to convert new ones.

| Prior controlled observation | Interpretation to test |
|---|---|
| [Static snapshot](../benchmark/results/probes.log) still returned 30 days until explicitly refreshed | Compare source mode with companion snapshot mode. Is stale content detected automatically in either? |
| A hand-written React adapter shared cart state, while an open tab retained the original price | Separate integration quality from freshness at checkout. A static bundle alone cannot establish the current price. |
| A successful runtime receipt contained a rejected request. The demo API created two records for a repeated ID | Measure transport success, business acceptance and deduplication independently. The deliberately simple server lacks idempotency. |
| [Changed tour partner](../benchmark/results/partner-change.log) lost its read capability. Ten selected checks passed while the expected read test was absent | Pin expected actions and test IDs independently of what the changed partner advertises. A missing required test counts as uncovered. |

The prior Gemma/DSH pilot was incomplete. Exclude it from model rankings. The [Codex/Sol evidence](../benchmark/sol/REPORT.md) supersedes the pilot for conversion quality.

## 3. Codex and Azure setup

Use a pinned upstream [Codex CLI](https://github.com/openai/codex) as a replaceable worker. Keep orchestration, evaluation, credentials and publishing outside the worker. No fork in the first release. Record the CLI package version, binary digest, skill commit, site revision, Node and browser versions, Azure deployment, actual model version, region, reasoning setting and price sheet for each run.

Microsoft [lists GPT-6.2 Sol](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure?view=foundry-classic) with Responses API support. Its [Codex guide](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/codex?view=foundry-classic) lists earlier validated combinations. Codex CLI 0.178.0 completed four conversions through the Azure relay.

**Verified deployment.** Azure CLI created `oaw-sol` in the existing South India account, Global Standard capacity 100, GPT-6.2 Sol version 2026-11-17. An authenticated Azure CLI POST to the v1 Responses endpoint returned `completed`, `OAW_OK` and 19 total tokens with response storage disabled. Global routing may process requests outside India. Capacity is a throughput setting, not a spending limit. A subsequent isolated Codex smoke test verified reading, patching, verifying and filtering the shell environment. See the benchmark record for the quota-handling setup.

Example for an isolated Codex configuration. The key-based option below follows Microsoft's example and has not been tested here. Prefer the verified identity path through a supported short-lived token mechanism or broker after validation. Keep credentials out of the repository and generated sites.

```toml
model_provider = "azure"
model = "oaw-sol"

[model_providers.azure]
name = "Azure OpenAI"
base_url = "https://aoai-orag-dev-gowtham01.openai.azure.com/openai/v1"
env_key = "AZURE_OPENAI_API_KEY"
wire_api = "responses"
```

**Gate zero.** Verify deployment identity, allowed region, quota and cost ceiling. In a clean disposable repository, prove a Responses call, one read, a scoped patch, a failing test followed by a passing test, and machine-readable results. Verify using sanitized endpoint and usage records that calls reached the intended deployment. Disable unintended provider fallback. Check that subprocesses cannot retrieve deployment secrets. If that cannot be guaranteed with direct key injection, use a credential broker before using customer code.

Use [non-interactive Codex](https://developers.openai.com/codex/noninteractive/) for repeatable jobs. The following is a proposed invocation for the future harness. Its prompt and schema files are still to be authored.

```sh
codex exec --sandbox workspace-write --json \
  --output-schema evaluation/run-result.schema.json \
  - < evaluation/prompts/portal.txt
```

Stage only the approved skill and fixture in the job. Store evidence outside the worker's writable directory. Collect a sanitized subset of event records and final output. Never treat the worker's self-report as a test verdict. Use an independent runner for browser checks. The verifier owns the expected answers and cannot be edited by the model.

## 4. Benchmark before product development

### Controlled sequence

1. **Freeze inputs.** Begin with [the existing fixtures](../benchmark/fixtures) and upstream revision `329ed5c840fdba845880401ff4c1fe3394a7a8c9`. Preserve pristine sources. Add revision fixtures, stable clocks, an independent acceptance ledger and an expected-capabilities file. Keep a separate branch of tests for the latest upstream revision.
2. **Reference control.** Run the pinned upstream examples through the same tools. Record every case ID, skip and failure. Verify that changing one expected fact or removing a required action causes the independent evaluator to fail.
3. **Unassisted conversion.** Invoke agentify-website explicitly. Supply only one site's task, source, permitted operations and owner decisions per run. Approve public reads only where stated. Supply no custom adapters, generated answers or maintenance logic. Preserve a pristine copy of the skill.
4. **Freshness test.** Apply each mutation independently to the authoritative input, with no regeneration. Record which surfaces adapt, remain stale or stop working. Run the unchanged skill again with the updated source. Compare clean regeneration with the existing published copy and measure lost manual edits.
5. **Controlled repair.** Give Codex the failing business assertion and the existing output. Allow one bounded repair attempt with no edits to the oracle, source-of-truth data, permissions or test fixtures. Record extra time and cost. Keep original and repaired scores separate.
6. **Attribution.** For failed cases, try a minimal hand-written adapter as a positive control. If that passes, inspect the generated integration. If it fails too, examine fixture contracts, runtime behavior and verifier assumptions. Reproduce on a fresh checkout before classifying a capability gap.
7. **Transfer test.** Reserve one unseen site per track with different routes, field names and UI layout. Do not tune prompts against these. Repeat after any proposed improvement.

**Run budget.** First smoke pass is four jobs. Proposed main study is three clean conversions per track, then one primary update per conversion, for 24 jobs before repairs. Reserve at most 12 repairs and four holdouts. Measure each stage separately. Calibrate timeouts using the smoke pass and freeze them before scoring. Start with a 30-minute ceiling per job and concurrency one. Set a hard Azure spend limit in the runner before launch using actual deployment rates. Stop on missing usage accounting, quota exhaustion or unapproved data exposure. Report censored runs as timeouts. Three replicates are directional evidence.

### Independent verification

- **Artifacts.** Parse the manifest, resolved graphs and links. Compare runtime hashes, expected action names, schema, peer origins, CORS and caller policy. Verify source files stayed intact and unrelated customer changes survived.
- **Browser.** Run the skill's build check, generated tests, partner diagnostics and official checker on served URLs. Label scripted and live inference separately. Test fresh and open tabs, declines, partial results, retries and origin changes.
- **Business.** Assert visible text and citations against current source records. Compare receipts to the server ledger. Track a missing capability even if the upstream checker omits a conditional test. Include one negative test per promised action.
- **Discovery.** Inspect rendered and no-JavaScript HTML, canonical URLs, internal links, sitemap, crawl rules and applicable structured data. Track agent manifests separately. No claim of indexing, recommendation or revenue from a crawl alone.
- **Privacy.** Use synthetic accounts and sentinel fields. Check that buyer cost limits and credentials never reach partners, generated public assets, logs or unrelated model routes. Do not collect raw session cookies or internal reasoning.

### Scorecard and decision rules

| Measure | Calculation | Proposed gate |
|---|---|---|
| Independent completion | Successful fresh conversions divided by all attempts, including timeouts | At least 2/3 per track before unattended pilot |
| Required coverage | Executed mandatory assertions divided by frozen expected assertions | 100%. Skips and absent tests stay visible |
| Business correctness | Correct outcomes divided by expected journeys | All critical cases pass before release. Report each track separately |
| Change resilience | Correct results after mutation, before and after repair | No stale critical facts, silent quantity changes or unrelated edits after review |
| Human effort | Active review and correction minutes versus manual baseline | Pilot target of 50% lower median effort |
| Unit economics | Total inference, compute and reviewer cost including failed attempts divided by accepted releases | Below observed manual cost. Report undefined when none pass |

Block release for any unauthorized side effect, duplicate commitment, private-field exposure, false success, or unapproved increase in scope. Do not average these away. Record infrastructure, model, skill, runtime, application and evaluator failures separately. Publish counts, ranges, median time and the reproducible failing case.

**Build decision.** If the skill handles initial conversion reliably, keep it upstream. If failures cluster around source discovery, start with a repository inventory and framework-specific guidance. If the skill passes but updates fail, prioritize dependency mapping and task regression tests. If failures originate in the customer's API, sell an integration contract or require a backend fix. Avoid building a generic compiler on the strength of four examples.

## 5. Product architecture after the benchmark

Own the release decision and evidence. Let the upstream skill handle initial conversion wherever it performs well. Keep the Codex CLI replaceable. A customer opening a published website should never depend on a running Codex job.

| Layer | First implementation | Enterprise expansion |
|---|---|---|
| Source and ownership | Read-only Git checkout, CSV or JSON product records, declared routes and action handlers | CMS, PIM, ERP and CRM adapters with separate tenant identities and per-field permissions |
| Job orchestration | Python coordinator, durable job records and isolated Codex workers | Queue, leases, cancellation, per-tenant concurrency, customer-hosted runners |
| Business facts | Versioned JSON mapping with source, owner, visibility, consumers, expiry and test IDs | Dependency index across brands, regions, locales and external partners |
| Release verification | Static checks, Chrome journeys, scripted model, separate live-model sample | Continuous partner probes, staged rollout, rollback and expiry alerts |
| Publishing | Reviewable Git patch and immutable preview. Customer CI deploys the approved commit | Approval groups, environment policies, canary releases, revocation and release history |
| Measurement | First-party request IDs and a simulated acceptance ledger | Consent-aware CRM reconciliation, qualified opportunities and won gross profit |

### A change from source to production

1. A PIM event changes P17's minimum. Deduplicate on tenant, source ID and revision. Reconcile periodically to catch missed events. If the source digest is unchanged, do no work.
2. Resolve dependencies. A release candidate lists affected pages, public projections, terms actions, external partners and test IDs. Flag conflicting sources for the business owner. Never infer which conflicting price is authoritative.
3. Regenerate routine values with deterministic code. Invoke Codex for new layouts, schema changes or diagnosed failures. Limit its inputs to allowed files and a redacted change description. The worker can propose changes but cannot deploy.
4. Compare old and candidate experiences with the same pinned customer journeys. A mandatory test disappearing blocks release. Re-run against the current source revision immediately before approval.
5. The owner sees the consequences of accepting or rejecting the update. Sign off on the exact reviewed revision. Invalidate the approval if any input, permission or output changes.
6. Publish through customer CI. Probe the live site from another origin. Roll back broken code, but continue validating current commercial terms server-side. Disable an affected action if safe rollback is impossible.
7. Record the outcome against the same revision. A tool invocation, an HTTP success, an accepted RFQ and a sales-qualified opportunity are distinct events.

### Minimum records

| Record | Required fields |
|---|---|
| Source fact | Tenant, site, source pointer, stable record ID, revision, effective time, owner, visibility |
| Capability | Name, schema, effect, allowed origins, handler, approval type, dependencies, expected journeys |
| Run | Input digest, skill and harness versions, deployment, timestamps, cost, attempts, redacted evidence links |
| Release | Parent, artifact digest, diff, check results, reviewer, approval time, deployment target, rollback pointer |
| Outcome | Pseudonymous journey ID, request ID, release, channel with confidence, server decision, CRM status |

**Production boundaries.** Separate publisher credentials, visitor inference and supplier authentication. Never include the Azure worker key in the public runtime. Keep public network artifacts data-only. Maintain authorization and write validation on the owning origin. Enforce request deduplication with a server-side unique key and payload digest. Store accepted responses for reconciliation. An uncertain response never authorizes a second order. Minimize retained evidence and set a tenant-specific deletion policy.

## 6. Operator experience and Mobbin references

Design the key decision first. A commerce manager should be able to identify which customer promise changed, see proof and approve or route the issue without opening application logs.

- **Sites.** Sort by affected customer tasks and overdue facts. Show site, last verified revision, age, failed mandatory journeys, owner and next action. A filter selects brand, locale, change source or status. Include an explicit untested state.
- **Release review.** Show current and proposed terms side by side. For P17 the headline reads “400-unit quotes will require revision.” Show 100 → 500, affected surfaces, the 400/499/500 test outcomes and an independent preview. Make approval unavailable until each critical check passes. Offer request changes and assign owner.
- **Deployment history.** Keep the selected site visible alongside its release history. Adapt the active release and previous-revision grouping from [Railway on Mobbin](https://mobbin.com/screens/fca24d24-ab3c-4dec-a5d3-e90b18e90af1?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp). Keep timestamps and reviewer identity visible beside the release digest.
- **Failed journey.** Lead with expected and observed results, impacted customers and remediation. Borrow the expandable diagnostic sections, highlighted error lines and log search from [Vercel on Mobbin](https://mobbin.com/screens/50a79ff4-37c0-4a9b-8df3-29599652a9fb?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp). Show missing checks separately from executed failures.
- **Outcomes.** Separate crawl requests, verified agent referrals, unknown traffic, RFQ starts, accepted RFQs and qualified leads. Exclude synthetic activity. Display the sample size and comparison period.

Test keyboard-only review, readable focus, text status labels, a narrow approval view and log redaction. In a usability study, ask five operators to find a missing permission, decide whether to release and identify the last safe revision. Target four independent completions within two minutes and zero accidental approvals.

## 7. Delivery plan and decision gates

Proposed dates assume a single builder. Commercial validation can extend beyond the demo. If the schedule compresses, protect the four-track evaluation and narrow the public demo.

| Dates in IST | Deliverable | Exit decision |
|---|---|---|
| Dec 16–18 | Completed Azure and Codex setup, four conversions, scripted checks, mutations and live probes | Retain the skill. Fix provider assumptions in the next study |
| Dec 19–22 | Cost the repeated study, freeze holdouts and replay the highest-risk changes | Publish per-track counts, failure examples, intervention time and provider cost. Choose the smallest repeatable gap |
| Dec 23–27 | If justified, prototype a release check for stale terms, lost capabilities and ambiguous transactions | Demonstrate a previously silent missing read and a correct blocked release. Preserve an allowed unrelated edit |
| Dec 28–Jan 2 | Connect supplier and Recovery Desk. Build release review and a confirmed simulated RFQ | Buyer obtains current terms after consent. Withdrawal, stale terms and duplicate submission have distinct outcomes |
| Jan 3–6 | Holdout sites, usability review, production browser checks and licensing review | Publish reusable evaluator, documented fixtures and reproducible evidence. Keep credentials, customer data and private infrastructure settings out of the public repository |
| Jan 7–9 | Final deployment, screenshots, English description and entrant-narrated public YouTube demo | Verify public URLs in a clean browser and submit early. Reserve January 10–11 for issues |
| First 30 days after challenge | One design partner, two product families, 20 real anonymized tasks | Confirm source ownership and compare assisted releases with existing maintenance effort |
| Days 31–60 | Read-only CMS/PIM synchronization, role-based review, incident routing and customer CI | Demonstrate safe replay, restore and scoped access across two brands |
| Days 61–90 | Paid pilot with matched cohorts and CRM integration | Expand only if savings exceed operating cost and the buyer agrees to renew |

### Four challenge criteria

| Devpost criterion | Demonstration |
|---|---|
| Technological implementation | Live browser composition across two origins, consent, grounded tools and independent verification |
| Design | A planner understands the changed minimum, waives no permission and completes one valid request |
| Potential impact | Measured correction time and reusable capability regression checks with fixtures |
| Quality of idea | Show a conforming site whose business relationship broke, then catch that break with a test preserved across versions |

**110-second demo.** Spend 15 seconds on the buyer's 400-unit need, 20 on permission loss despite a green structural check, 25 on the missing capability and reviewed correction, 30 on the live supplier interaction and confirmed request, then 20 on a verified receipt and measured result. Show a genuine permission restoration only by an authorized owner. Use the minimum-order scenario alone if time is tight.

Check the opening specification and current profile. Recheck the latest upstream validator separately from the pinned benchmark. Devpost closes January 11, 2027 at 21:30 IST. Keep judging access free and operational through judging. Plan hosting through January 26 as a buffer.

## 8. Commercial proof

Sell a scoped evaluation to a distributor managing multiple catalog revisions each month. Include a readiness report, the first agentic site, evidence of broken journeys and a monitored pilot. Test annual pricing per managed business process across agreed channels with included verification volume. Test willingness to pay before setting a price.

Measure editor hours, manual correction minutes, time from source change to verified release, accepted requests per eligible start, qualification rate and duplicate records. Compare similar product families before and after rollout. Track mix changes and avoid causal claims on low volume.

**Monthly contribution** = verified labor hours saved × loaded hourly cost + attributable incremental won-order gross profit − inference, hosting, support and amortized integration cost. Count a saved hour once. Track reach separately. Exclude hypothetical downtime and unqualified traffic from claimed financial return.

The commercial go/no-go decision requires one named budget owner, a repeatable gap on a holdout, measurable recurring value and a safe release process. Otherwise offer the evaluator as a focused tool and defer the larger platform.
