# OpenAgenticWeb | Enterprise website publishing and maintenance

**[Current product plan — convert existing enterprise web apps with Codex](APP_CONVERSION.md)** · [Interactive walkthrough](PILOT_ECONOMICS.html#convert)

The conversion plan governs product scope. The industrial quote workflow is the first example.

**The product helps a web team publish capabilities that customers and their agents can use, then keeps those capabilities working as the business changes.** DeepSeek Harness (DSH) runs the publisher workflow. The generated websites run independently in ordinary browsers.

First buyer: head of digital commerce at an industrial distributor. Daily users: catalog manager and web engineer. First outcome: a buyer finds the right part and submits a complete, valid request for quotation (RFQ) without a sales rep correcting stale information. [Recovery Desk](RECOVERY_DESK.md) is one external buyer of the generated supplier site.

## What the enterprise installs

A DSH profile and TypeScript plugin in its development environment, a versioned site configuration in Git, and a CI job. The first release supports static HTML plus an approved JSON catalog and a declared quote form. It can create a standalone site from a template or add an agent interface to an existing site. A public URL alone supports a read-only assessment. Changing a site requires an authorized repository or CMS integration.

The upstream agentify-website skill already covers initial conversion. Reuse its runtime, graph builder and checks. Our contribution is a maintained mapping from each source field to its published uses, regression tests for customer tasks and evidence of resulting business events. Test the value against a team using the starter alone.

## The release that sells the product

1. An operator asks DSH to make a distributor's catalog searchable by part and allow quote requests. DSH inventories approved inputs, proposes mappings and shows what will be public. The owner approves the mapping and the actions.
2. DSH calls the builder, previews a product page, checks it with an independent browser and presents a reviewable change. A reviewer merges through the normal deployment process. A buyer can now request 400 units of P-17, whose minimum order is 100.
3. The catalog manager changes the minimum to 500. The old site still passes structural checks. A test against the new source catches the incorrect 400-unit offer. DSH identifies the affected page, data, agent answer and quote validation, generates a patch and reruns the buyer journey.
4. After review, the same 400-unit request explains the minimum and offers to revise the quantity. It never silently increases the order. At 500, explicit confirmation creates one simulated RFQ with a receipt. A repeat click creates no duplicate.
5. Show both revisions, the failed and repaired test, and one accepted demo RFQ. Run the same plugin on a second catalog with different column names. No distributor-specific branches in the plugin.

This is the primary demo. The optional freight example uses a later pickup-ready time to change the buyer's recovery decision.

## Three audiences for the same facts

| Audience | Published surface | How we verify it |
|---|---|---|
| Ordinary visitors and crawlers | Accessible product HTML, stable canonical URLs, internal links, sitemap and applicable Product JSON-LD | Fetch without JavaScript, compare visible facts with source, check indexing directives and structured data |
| Compatible agentic sites | Public manifest, resolved network, peer bindings and browser runtime | Independent buyer discovers the network with consent and runs it locally |
| Customers taking action | Validated quote form, confirmation and receipt | Server or demo sink accepts once, records the revision and reports a business event |

Never invent a price, rating or offer to fill markup. Preserve publisher crawl restrictions. [Google's product guidance](https://developers.google.com/search/docs/appearance/structured-data/product) describes eligibility for richer presentation. Do not promise rankings, citations or universal support for upstream manifests. A crawler fetching a file does not establish purchase intent. A peer may execute locally with no further publisher contact.

## DSH is the publisher

Use a version-pinned [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) profile. Follow its [tool registration contract](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/adding-a-tool.md) with Cordis, defineTool and ctx.tools.register. Start interactively in DSH Web. Load the same plugin in a restricted [headless profile](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/cli/README.md) for CI. These tool names are proposed project code.

| DSH tool | Responsibility | Output |
|---|---|---|
| site_inventory | Inspect allowed files, public routes, catalog schema and declared actions | Evidence with source paths and unresolved questions |
| site_plan | Compare snapshots, trace affected capabilities and propose field bindings | Versioned mapping diff and required approvals |
| site_build | Invoke deterministic templates and the upstream graph builder in staging | Preview, generated file hashes and patch |
| site_verify | Run conformance, source parity and browser journeys | Per-task evidence, failures and affected records |
| site_propose | Attach patch, test report and rollback revision to a review request | Local review bundle, optionally a draft PR in an authorized installation |

DeepSeek Flash via [deepseek-flash](https://api-docs.deepseek.com/updates/) interprets unfamiliar catalogs, proposes mappings, diagnoses failures and chooses the next tool. DSH owns the multi-step session, tool calls and explanations. Deterministic code owns the public field allowlist, calculation, validation, file writes and release checks. Save the DSH run reference alongside a redacted report. Test that the profile loads and invokes actual tools before expanding the UI. DSH is in developer preview, so pin and retest upgrades.

**Maintenance loop.** A Git change, future CMS webhook or scheduled CI reconciliation starts a job. Hash source snapshots and compare with the last approved release. Skip unchanged builds. Apply approved mappings to routine value changes without another model call. Let DSH investigate schema changes or failing journeys, with one bounded repair attempt before human review. Do not let a repair alter the expected business rule or weaken a test. A deployment job checks the reviewed commit, publishes atomically, runs a smoke test and can restore the previous assets. Always validate current terms on submission, even after rollback.

**Boundaries.** Run against a scoped checkout with no production credentials or unrestricted shell in the model profile. Treat page content as data. Generate only inside owned paths and a marked integration point. Refuse to overwrite manual edits. Block publication on unknown data exposure, removed required fields or new write permissions. Keep private costs, customer records and credentials out of public graphs, model inputs and logs. High-frequency stock and negotiated prices require authorized live reads with freshness checks. Never bake them into public graph instructions.

## Implementation map

- packages/dsh-publisher holds the plugin, profile configuration and tool presenters.
- packages/site-contract holds versioned schemas, provenance and dependency tracking. Example mapping below.
- packages/publisher renders HTML, structured data, public catalog projections, runtime configuration and graphs. Reuse upstream tools behind a pinned adapter.
- packages/verification contains browser journeys, artifact parity checks and report generation.
- examples contains the existing supplier site, a second new site and Recovery Desk buyer. Keep the current Python skeleton available for an optional RFQ service.
- tests/fixtures holds source snapshots, expected answers, consent refusals and simulated receipts.

```json
{
  "capability": "request_quote",
  "recordKey": "sku",
  "minimumQuantity": {
    "source": "catalog.minimum_order",
    "type": "positive_integer",
    "visibility": "public",
    "consumers": ["product_page", "public_catalog", "quote_validation"]
  },
  "action": {"handler": "requestQuote", "confirmation": true}
}
```

Bind actions only to reviewed handlers. A peer running a graph in its tab cannot automatically call a supplier's local page functions. For the MVP, let the peer read a small public catalog projection and hand off to a prefilled supplier page. Revalidate there. Require approval before submission and report an uncertain write without automatic retry. Label all demo transactions.

## What an enterprise gets paid back for

| Business problem | Measured outcome | Evidence |
|---|---|---|
| Product changes leave stale answers | Time from approved change to verified publication, stale facts per 100 sampled SKUs | Catalog timestamps and release reports |
| Sales must chase missing information | Accepted, complete RFQs per 100 quote starts, correction minutes per RFQ | Form events and sales review |
| Digital channels break after releases | Percentage of agreed buyer journeys passing, time to repair | Fixed regression suite and incident history |
| New sites require repeated custom work | Engineer hours to onboard the second brand or partner | Time logs against starter-only baseline |

Separate observed crawler requests, synthetic tests, consented referrals, form starts, accepted requests and CRM-qualified opportunities. Use a first-party request ID to deduplicate. Count unknown origin separately. Exclude demo traffic and synthetic probes from commercial metrics. A receipt establishes acceptance only. Track revenue only after a CRM match.

**Pilot proposal.** One distributor, two comparable product families, 20 representative buyer tasks and at least two catalog revisions. Measure the existing process first. Roll out to one family and retain the other for comparison. Review mismatched cases with sales. Proposed gates are 100% source parity on tested critical fields, no duplicate or unauthorized writes, 50% less publisher maintenance time and no decline in qualified RFQ rate. Extend the pilot if volume is too low to assess conversion.

Monthly value = verified maintenance and correction hours saved × loaded hourly cost + incremental won-order gross profit attributable to the rollout − operating costs. Avoid double counting. Sell an implementation pilot, then managed monitoring, enterprise connectors, approval routing and multi-site reporting. Release the plugin and sample sites as reusable open-source tooling. Validate demand before investing in a hosted dashboard.

## Build sequence for one developer

| Dates, IST | Deliverable | Exit test |
|---|---|---|
| Dec 16–18 | Pin DSH and upstream tools. Register one real inventory tool. Deploy a minimal supplier with a grounded lookup. | DSH Web and headless both inspect the fixture. Full checker passes with live inference. |
| Dec 19–22 | Build create and update modes with approved mappings. | Generate a new site and patch an existing one. Identical rerun yields no diff. |
| Dec 23–26 | Implement source change detection, preview, review bundle and rollback. | Reproduce 100 → 500 failure and repair. Renamed field pauses for review. Unrelated edits survive. |
| Dec 27–30 | Add independent buyer, consent, supplier handoff and demo RFQ sink. | Denied peer gets zero requests. Test 400, 499 and 500 units, stale tab, cancellation and double click. |
| Dec 31–Jan 3 | Add event report and second catalog. | Show one accepted request, separate synthetic events and reuse the same code. |
| Jan 4–7 | Test with independent users, document setup, verify published sites. | Fresh checkout and browser reproduce the workflow. Record actual timings and limitations. |
| Jan 8–9 | Record demo and submit early. | Confirm all links in clean browser. Keep Jan 10–11 for issues. |

Protect DSH integration, working public browser sites and the change-and-retest demo. Cut the carrier, hosted dashboard, general CMS support and automatic PR creation first.

## Challenge release gate

The rules refer to the opening profile 0.2. Check compatibility with it and the current 0.3 profile. Publish HTTPS sites with agent-manifest.json, resolved Neuro SAN JSON, links.json, CORS for public artifacts, browser JavaScript, interactive UI and grounded site actions. Use the caller's router for peer execution. Show destinations, consent, tool use and errors. Test browser inference independently of DSH.

Run build_network.mjs --check and check_partner.mjs during development. From the official checker repository run node conformance/check_site.mjs against each public URL with Node 22+, Chrome and the appropriate private test key. Confirm the real request ran. A skipped request can still show PASS.

Devpost closes January 11, 2027 at 21:30 IST. Submit public URL, English description, screenshot, reusable code link and entrant-narrated public YouTube video. If using Otari, include account email and concrete feedback. Keep access free through judging and plan hosting through January 26 as a buffer.

**110-second demo.** Spend 15 seconds on a stale quote, 25 showing DSH generate a change and explain its diff, 20 on the failing and repaired test, 35 on the browser buyer discovering the supplier and confirming a valid RFQ, and 15 on the receipt and measured maintenance time. Label simulations and show the live generated site.
