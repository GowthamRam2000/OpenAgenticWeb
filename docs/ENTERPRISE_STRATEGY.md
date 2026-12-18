# Which orders are we accidentally turning away?

**[Current product plan — convert existing enterprise web apps with Codex](APP_CONVERSION.md)** · [Interactive walkthrough](PILOT_ECONOMICS.html#convert)

The conversion plan governs product scope. The industrial quote workflow is the first example.

**Investment memo · OpenAgenticWeb · 16 December 2026**  
**Decision** — Fund a paid experiment with one industrial distributor. Keep the upstream skill unchanged. Delay a general platform until the experiment demonstrates a recurring advantage over the customer's existing tools.

A distributor changes a minimum order quantity. The seller's ERP is correct. The website builds. The assistant answers accurately from the page. An existing customer can still walk away from a purchase the seller would gladly fulfill. Who can reconstruct why, correct the right channel and prove the customer could buy again?

The proposed product gives the head of digital commerce that capability across human and agent channels. Start at the point where a buyer decides whether to request a quote. Over time, help both sides find commercially feasible ways to fulfill demand under constraints they choose.

[First experiment](../benchmark/sol/REPORT.md) · [Technical plan](CODEX_AZURE_PLAN.md) · [Interactive economics](PILOT_ECONOMICS.html)

## 1 · The most revealing demo

**An invented scenario for the next test.** The benchmark verified a public minimum change from 100 to 500. Add a private contract allowing account A to order 250, while B remains on public terms. Both buyers need 400 units. Assume each change has taken effect and no prior binding quote applies.

| Buyer context | What should happen | What a simplistic fix would break |
|---|---|---|
| Anonymous crawler | Read the 500 public minimum and see that negotiated terms require sign-in | Publishing 250 leaks private terms |
| A, signed in, fresh tab | Learn that 400 qualifies and request a quote | Enforcing 500 everywhere turns away good demand |
| B, old tab showing 100 | Revalidate at submission, explain the change, preserve 400 and offer an exception route if allowed | Silently raising quantity creates an unwanted commitment |
| Buyer with an unexpired prior quote | Honor its version if the seller's rules preserve it | A global refresh might invalidate a legitimate promise |
| Agent whose grant was withdrawn | Stop private reads, explain the uncertainty and route to an authorized owner | Automatically restoring access violates the owner's decision |
| Seller accepted the request but the reply was lost | Reconcile against the seller's record before any retry | A second submission can duplicate work |

**The hidden insight is that different answers can all be correct.** The hard question is which answer this buyer was entitled to rely on at that moment. A product that forces consistency everywhere will actively harm this customer.

The demo should end with two receipts. One proves a qualified request was recorded once. The other proves an ineligible request was handled honestly without changing quantity or exposing another customer's terms. Show the same cases against a naive site-wide refresh. This is a stronger demonstration than an assistant answering five questions.

## 2 · How the product works on Monday morning

**Before a change.** The commercial owner imports one product family, a read-only eligibility endpoint, recent rule revisions and anonymized quote dispositions. The system proposes which source governs each claim and who can approve it. An owner signs off. If nobody owns a rule, surface that governance problem before automating it.

**On each change.** Show one decision in the team's existing issue tracker or release review. For example, “This release will hide the quote route for contract A. Public terms remain correct. Three recorded eligible starts would have encountered the rule last week. We do not know how many would have purchased.” Include the exact reproduction, affected cohort, unaffected control, proposed edit, owner and rollback. Group by root cause so one broken feed produces one decision.

**When creating or updating websites.** With source access, use Codex and the unchanged upstream skill to generate a reviewable site or patch. Keep approved public facts in versioned data, render HTML and machine-readable views from that data, and resolve private terms at request time. Rebuild affected views only. A URL-only scan delivers evidence and a proposed owner handoff. It cannot establish private entitlement or change the origin without access.

**At runtime.** Leave customer traffic on the existing site. Put final authorization, fresh eligibility, idempotency and reconciliation in seller-controlled APIs. Prefer a narrow existing API over copying a pricing engine. Use deterministic checks for known rules. Let the model investigate ambiguous changes, propose patches and explain evidence. It has no authority to set prices or approve its own work.

**After release.** Recheck an old tab, a fresh visit, the agent action and the backend decision. Connect permitted first-party intent IDs to later sales dispositions. Count one economic outcome across all channels. A buyer who moved to the phone may have created service cost while still purchasing. A crawl alone establishes neither demand nor a sale.

### Minimum durable data

| Record | Required contents | Why keep it |
|---|---|---|
| Commercial rule | Product, unit, territory, audience, source owner, effective interval, time learned, precedence, expiry and approved fallback | Replay a past decision without importing future knowledge |
| Publication | Source revision, dependent page, structured field, tool or feed, visibility and last observed revision | Locate the smallest repair and expose unknown external cache state |
| Attempt | Pseudonymous intent ID, channel, observed version, permission, intended quantity and eligibility evidence | Separate genuine demand from tests and repeated sessions |
| Decision | Allowed actions, chosen change, reviewer, reversal, evidence and control assignment | Learn which intervention helped |
| Disposition | Seller request ID, accepted, refused or unresolved, subsequent order, contribution and correction work | Tie remediation to commercial reality |

Keep account terms and raw traces in the tenant. Prefer an opaque eligibility result where contract details cannot leave the seller. Process only approved data in Azure. Provide retention controls, export, deletion and a customer-controlled runner. Do not make shared training rights a dependency.

## 3 · Which market should we enter?

| Candidate | First buyer and urgency | Why it could lose | Decision |
|---|---|---|---|
| Site conversion service | Digital agency launching an agent-ready site | Upstream skill improves and one-off work ends | Offer for onboarding and distribution |
| Crawler visibility and eligibility scans | Marketing wants inclusion in AI answers | Traffic is hard to tie to accepted business and platforms own discovery | Offer a limited public diagnostic |
| Cross-channel quote eligibility | Commerce director owns self-service and costly exceptions | Needs access to seller decisions and enough volume | First paid hypothesis |
| Automated supplier negotiation and fulfillment | Procurement leader owns stockouts and delivered cost | Requires partner participation, delegated authority and reliable inventory | Expand after proving one-sided value |

**Qualify narrowly.** Look for a distributor with overlapping public and account terms, recurring catalog updates, two or more customer surfaces, an inside-sales correction queue and an owner willing to share redacted dispositions. Ask for the last ten disputed quotes, the last two relevant changes, current checks and one case the team believes was handled correctly. Interview sales operations separately from engineering. Exclude a simple single-store deployment where an ERP-native connector resolves the issue.

**Who pays.** Start with the person accountable for digital orders and cost to serve. Sales operations validates corrections. IT owns integration and release authority. Finance validates incremental contribution. Ask which existing spend or operating target would fund renewal. A willing innovation team with no operational owner is weak evidence.

## 4 · The enterprise can already buy much of this

These are documented capabilities, not head-to-head trials. Absence from a vendor page is no evidence of a missing feature.

| Substitute | What it already offers | Test our added value against it |
|---|---|---|
| Upstream skill plus internal CI | Conversion, linking and generated tests. Our generated tests caught two intentional code changes | Can we discover a material lost path that their maintained tests miss at lower total effort? |
| [Cloudflare](https://developers.cloudflare.com/ai-crawl-control/reference/graphql-api/) and [Shopify](https://help.shopify.com/en/manual/online-sales-channels/agentic-storefronts/meta) | Crawler analytics and platform-specific AI channel attribution respectively | Can we explain a buyer who never reached an order across independently operated channels? |
| [Datadog](https://docs.datadoghq.com/getting_started/synthetics/browser_test/) plus internal scripts | Browser journeys and expected-state assertions | Can we derive the right new expectations from seller policy more cheaply than maintaining scripts? |
| [Sana Commerce](https://www.sana-commerce.com/) | ERP-backed terms and quote workflows | If a native integration fixes the problem everywhere, recommend it and decline the subscription |
| [Celonis](https://www.celonis.com/solutions/stories/conrad-electronics-process-mining) | Alerts and recommended actions for orders at risk | Feed independently reproduced pre-submission failures into the customer's existing process tools |

[Google UCP](https://developers.google.com/universal-commerce-protocol) is an additional channel to test when a customer uses it. Keep commercial rules portable. If the upstream protocol disappeared tomorrow, the old tab, negotiated terms and seller receipt would still matter. If agent traffic stays small, the pilot must pay for itself through today's human journeys.

## 5 · What could compound into a moat?

**We have no proven moat today.** Assume a competent competitor can copy the interface, hire an integration team and run the same model. Give the customer every rule and test on export. What still improves with each deployment?

| Asset | How it accumulates | Proof that it compounds | How it fails |
|---|---|---|---|
| Verified mapping of policies to actual buying paths | Every owner-approved change links the governing record to affected journeys, exceptions and outcomes | On later unseen changes, find more owner-confirmed issues per reviewer hour than fresh Codex plus existing CI | Every mapping needs bespoke consultants forever |
| Reusable library of difficult commercial cases | Abstract failures into synthetic cases such as tier precedence, quantity units, grandfathering and lost acknowledgements | An unseen distributor reaches verified coverage faster with the library than without it | Cases transfer poorly across ERP instances or verticals |
| Evidence about which remedies help | Record rejected recommendations, no-action controls, side effects and realized results within each customer | On withheld periods beat a simple “refresh everything” or “escalate everything” rule on net benefit | Too few outcomes, confounded history or repeated one-time fixes |
| Distribution through implementers | ERP and agency partners can run an exportable acceptance suite at launch and attach ongoing monitoring | Partners independently onboard a second client and the client renews after launch | Partners prefer one-time delivery or the suite becomes a free checklist |
| Bilateral compatibility, later | Suppliers publish permissioned test commitments. Buyers verify compatibility before a change goes live | Each additional supplier reduces integration work for existing buyers | Neither side receives value without the other, or participation is too costly |

The first asset creates customer-specific operating value. The second and fourth can become company-wide advantages. The third needs credible causal evidence. The fifth is a possible network effect only after reuse is measured. Keep raw customer data isolated. Derive cross-customer cases from public rules, independently authored examples or explicitly permitted abstractions.

**Open deliberately.** Publish a portable rule format, local runner and synthetic challenge suite. Charge for maintained connectors, continuous evidence, approved remediation and reconciliation across channels. Let partners contribute test cases. If buyers only value the initial scan, operate a services business or stop.

## 6 · WebMCP as a second way into the same business

The pinned upstream MVP lists WebMCP as additional work. The community directory already lists projects advertising WebMCP. Bridging alone offers little differentiation.

A website assistant serves a visitor on the site. WebMCP lets a supporting browser agent use tools offered by the active page. A crawler may only fetch HTML. Provide public facts in accessible HTML and structured data, keep the ordinary form, and enable each agent path independently. WebMCP cannot guarantee indexing or reach an arbitrary remote supplier. Keep inter-site permissions and upstream linking separate.

**Evidence on this machine.** [Default headless Chrome 159](../benchmark/sol/results/webmcp-probe.json) exposed none of the three registration paths checked on an intercepted secure test page. [Temporary experimental switches](../benchmark/sol/results/webmcp-experimental.json) enabled document.modelContext. A duplicate registration failed and the same name worked after abort. No test invocation method was exposed. The [probe](../benchmark/sol/webmcp-probe.mjs) verified registration only. Run with Node from benchmark/sol, with and without `--experimental`. This result describes one browser configuration.

[Chrome's guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/webmcp/webmcp) covers document.modelContext and HTML form annotations. The [December 14 draft](https://webmachinelearning.github.io/webmcp/) describes window.toolManager. Track versions separately. Feature-detect, choose one tested interface per page and unregister on navigation or session change. Leave unsupported configurations on the ordinary site. Record unsupported, registered, discoverable, invoked and verified separately. Avoid claiming conformance from method presence.

| Stage | Expose | Evidence required to proceed |
|---|---|---|
| Public read | One tool to read the public minimum, unit, effective revision and source | A real supporting client discovers it, invokes it and sees 500 after the update. Independently verify the normal page and upstream action. No duplicate tools after navigation |
| Private eligibility | Return a scoped eligibility decision for the signed-in buyer's requested quantity | Seller checks session and rights on every call. Test logout, switching accounts and missing permissions. Never embed private terms in public descriptions |
| Draft quote | Prepare a visible editable draft using a shared application command | Manual and agent edits remain in sync. Validate unit and quantity. No automatic submission. Test cancellation and an expired quote |
| Submit later | A separate explicit confirmation bound to account, terms revision, quantity and payload | Seller API provides deduplication and lookup. Check lost responses and concurrent tabs. Disable this path if the API cannot prove acceptance |

Use an allowlist reviewed by the merchant. An upstream local-only action remains local unless separately approved. Never mirror the whole action registry. Test imperative registration first. Evaluate declarative annotations for one simple search form separately, avoiding duplicate exposure and automatic submission. Treat an interrupted request as unresolved until reconciled.

## 7 · What people see and what Codex does

[Open the interactive concept](PILOT_ECONOMICS.html). It uses fictional data. The review view draws from the release history and diagnostics references in the [Mobbin design notes](CODEX_AZURE_PLAN.md#6-operator-experience-and-mobbin-references).

1. **Connect.** Choose an existing repository or a new site from approved content. Choose the business goal, policy source, evaluator, domains, permitted tools, approvers and evidence retention. Preview what will become public. A read-only import is sufficient for discovery.
2. **Review.** Show the decision first, the buyer contexts side by side and the evidence below. Select a proposed correction to see whether the right customers qualify. Expand the raw trace only when needed. Block unsupported channels from being promoted as verified.
3. **Buyer view.** The distributor keeps its branded product page. Visitors see current public terms, a sign-in route and a normal quote form. A browser agent can prepare the same draft where supported. Only the seller's confirmed receipt can change status to accepted.
4. **Outcomes.** Compare eligible starts, unique accepted requests, downstream won contribution, manual handling and unknown outcomes. Keep modeled economics on a separate tab from actual results.

**Codex is the engineering worker.** A deterministic scheduler receives Git, catalog or policy events, identifies affected claims and sends only allowed files and a scoped task to an isolated Codex CLI workspace. A credential broker routes it to Azure GPT-6.2 Sol. Keep the unchanged skill for initial conversion. Use a separate task for a thin WebMCP adapter and site-specific repairs. Keep both diffs identifiable. Routine changes to known fields use templates and invalidation without another model call.

The worker returns a patch, affected rules, declared permissions, tests and rollback notes. A separate runner holds back expected cases, inspects the diff and compares the preview against seller decisions. The owner approves the exact digest through customer CI. Retain evidence, rerun after deploy and revert the release or disable the affected tool on regression. A rollback cannot undo an accepted transaction. Reconcile it with the seller. Keep the model outside the synchronous checkout path. Pin CLI, upstream revision, browser and model for comparisons. Enforce budget and provider restrictions before customer work.

## 8 · Four ambitions and the experiment that earns each

| Axis | Ambition | Test that could defeat the thesis |
|---|---|---|
| Speed | Tenfold less operator effort at equal quality and a verified routine preview within five minutes at p95 | Counterbalance matched unseen changes with and without assistance. Include review, waits and rework. Reject the claim if errors rise. Our first generation spent 74% of elapsed time in backoff |
| Altitude | Prevent feasible demand from being turned away. Ultimately help a buyer avoid a production interruption | Follow accepted requests into wins, delivered margin and on-time fulfillment. If the sale would have occurred by phone anyway, attribute only verified handling savings |
| Depth | Reconstruct exactly what was knowable and enforceable at each decision | Replay two timelines, when a rule was effective and when it was learned. Test unit conversions, 499/500/501, old tabs, expired grants and lost acknowledgements. Have a blinded operator review disagreements against the seller ledger |
| Range | Find better actions than a website edit | Combine search retrieval, contract interpretation by the owner, constrained fulfillment planning, user research and contribution accounting. Compare a content fix, approved alternate lot, human exception and no intervention at fixed margin and consent |

## 9 · How a deal earns renewal

**Offer to test.** Quote USD 7,500 for a six-week diagnostic credited toward a USD 36,000 annual subscription covering one business process across agreed channels, with an explicit execution allowance. These are negotiation hypotheses. Charge integration separately if required and include it in the buyer's economics. Never price per alert or crawler hit. A second jurisdiction or workflow expands the scope only after verified value.

**Illustrative economics.** 4,000 unique eligible starts per month × 4% affected × 50% corrected × 10% incremental win probability among corrected starts × USD 800 contribution yields USD 6,400. Add only independently realized savings of 60 hours × USD 50. Deduct USD 1,400 ongoing customer cost, USD 3,000 subscription and USD 12,000 one-time customer integration. Year one nets USD 48,000. Excluding labor savings leaves USD 12,000. At half the assumed incremental wins with no labor savings the customer loses USD 26,400. These examples assume a full 12 months of operation, no ramp and no double counting. Adjust inputs in the [calculator](PILOT_ECONOMICS.html#economics).

**Seller discipline.** At USD 36,000 recurring revenue a proposed 75% gross margin permits USD 9,000 annual direct delivery cost, including support and inference. Track onboarding separately. If the next integration requires a custom engineering team, reprice or stop. Do not subsidize consulting with hypothetical future network value.

**Six-week pilot with a longer outcome window**

- Week 1 — Obtain one accountable sponsor, permissioned samples, the current process and a signed metric definition. Freeze the comparison before looking at treatment outcomes. Stop if disputed requests cannot be linked to a decision source.
- Week 2 — Replay past changes with the existing stack, add the simplest native fix, then measure incremental findings from an independent buyer test. Include unaffected controls. Require two distinct owner-confirmed, recurring failures that remain after the cheap fix before commissioning automation.
- Weeks 3–4 — If justified, run in shadow mode. Test the public WebMCP read with a real client and the same journey without it. Measure actionable findings per reviewer hour, misses, time to correction and false alarms. Show the owner the evidence without changing production.
- Weeks 5–6 — Trial a reversible intervention on matched account groups when allowed. Correct material errors for everyone. Randomize workflow assistance where safe, account for shared catalog changes and follow all cohorts through a normal sales cycle. Measure time saved separately from recovered demand.
- Renewal — Require customer-confirmed net value after all costs, an accountable budget owner and a second deployment with lower effort. Report uncertain outcomes as uncertain. Extend observation if sales lag or sample size prevents a credible estimate. Decline a platform rollout if ordinary CI or a connector achieves the same result.

**Measurement rule.** Determine eligibility independently at first observed intent before assistance. Deduplicate repeat visits and count one accepted, correction-free request within the agreed window per eligible intent. Track false acceptance, erroneous refusal, manual escalation, contribution and unknown status alongside it. Separate simulated failures from observed abandonment. For unlinked outcomes report a range with none versus all resolved successfully. Never manufacture a denominator for buyers who left no observable signal.
