# OpenAgenticWeb architecture and state map

Sprint 19 · 18 December 2026 · [Design system](../DESIGN.md) · [Executive deck](EXECUTIVE_DECK.html) · [Verification report](../studio/reports/sprint19.md)

## Platform at a glance

A release owner can enable 23 of 28 workflows across three pinned applications. Fifteen workflows read records and eight prepare drafts. Five remain manual. All 23 attempted synthetic tasks passed. The 7/19 previous-release comparison covers Kanboard and Datasette only. [Portfolio aggregation](../studio/server/governance.mjs) keeps the two populations separate.

**Evidence boundary** — Historical Azure trials cost $0.05598 in total, about $0.0024 per verified task. The cumulative ledger includes other work. Sprint 19 used saved evidence, disposable settings, scripted responses and loopback Chrome. Its results establish fixture behavior. They leave production economics, public HTTPS delivery, real customer authorization and a fresh live-model run unverified. A matching digest establishes consistency with the saved patch. It cannot establish authorship.

## Release lifecycle

```mermaid
stateDiagram-v2
  [*] --> Preflight
  Preflight --> RecipeReview : Unknown stack or revision
  RecipeReview --> Preflight : Register reviewed profile
  Preflight --> Eligible : Stack, license, revision and budget checked
  Eligible --> Converting : Operator starts conversion
  Converting --> Candidate : Build isolated overlay
  Converting --> Active : Failure retains current release
  Candidate --> Verifying : Check patch digest and browser behavior
  Verifying --> Candidate : Failure clears verification
  Verifying --> Reviewed : Evidence recorded
  Reviewed --> Active : Approve matching digest and activate preview
  Reviewed --> Active : Discard and retain prior version
  Candidate --> Active : Discard
  Active --> Trials : Authorized measurement
  Trials --> Active : Save results or surface failure
  Active --> Candidate : New patch proposed
  Active --> History : Select previous verified digest
  History --> Active : Confirm and switch or cancel
  Active --> DriftReplay : Replay in disposable overlay
  DriftReplay --> Active : Report result without activation
```

[Catalog](../studio/server/catalog.mjs) checks the revision, verified state and patch hash before starting each application server. [Request handling](../studio/server/server.mjs) checks the selected release before mutation. A stale request conflicts. [Release storage](../studio/server/releases.mjs) archives versions and changes the active pointer. Policy can lower a workflow ceiling. Its [journal](../studio/server/policy.mjs) binds changes to the release and detects truncation. The onboarding start endpoint records eligibility for manual conversion and returns `started: false`.

## Surfaces and protocols

```mermaid
flowchart LR
  Owner[Release owner] --> Studio[Studio catalog and application UI]
  Studio --> API[Application server]
  Studio <-->|AG-UI events| Assistant[Release assistant]
  Assistant --> API
  API --> Store[(Release artifacts and policy journal)]
  API --> Preview[Disposable application preview]
  Preview -->|WebMCP| Bridge[Open-code action bridge]
  Store -->|Digest checks| Build[Flagship build]
  Build --> Site[Flagship evidence and WWAW hub]
  Visitor[Reviewer] --> Site
  Site --> Bridge
  Site --> Consent{Origin approved}
  Consent -->|Yes| Peers[Verifier and three application peers]
  Consent -->|No| Local[Saved evidence]
  Clients[MCP and A2A clients] --> RPC[JSON-RPC and discovery cards]
  RPC --> API
  RPC --> Site
  Site --> Charter[(Charter chain)]
  Site --> Router[Publisher router]
  API --> Governor[Spend Governor]
  Router --> Governor
  Admin[Local admin] --> Settings[(Shared settings)]
  Settings --> Governor
  Governor --> Ledger[(SQLite)]
  Governor -->|Enabled and reserved| Azure[Azure model]
```

[Protocol dispatcher](../studio/server/protocols.mjs) serves MCP tools, A2A tasks, agent discovery and OpenAPI. The [browser bridge](../packages/wwaw-webmcp-bridge/index.mjs) maps the workflow contract to WebMCP and WWAW actions. The [AG-UI tests](../studio/tests/agui.test.mjs) check streaming order and proposals. The assistant sends the latest turn, inspects release evidence and proposes a separate confirmation. It cannot activate a release by generating prose.

## Flagship evidence and consent

```mermaid
stateDiagram-v2
  [*] --> Boot
  Boot --> Unavailable : Evidence read failed
  Boot --> Ready : Evidence loaded
  Ready --> Search : Ask
  Search --> Local : Runtime unavailable or router declined
  Search --> Routed : Publisher router accepts
  Routed --> Local : Empty result or error
  Routed --> Answer : Grounded tool result
  Local --> Answer : Label local matches
  Answer --> Ready
  Ready --> Consent : Request a peer
  Consent --> Skipped : Decline before contact
  Consent --> Approved : Allow one origin
  Approved --> Deterministic : Live disabled or receipt collection
  Approved --> Live : Enabled individual verification
  Deterministic --> Receipts
  Live --> Receipts
  Receipts --> Consent : More independent origins
  Skipped --> Consent : More independent origins
  Receipts --> Ready : Inspect verification records
  Skipped --> Ready : No approved peers
  Approved --> Stopped : Invalid network or quota
  Stopped --> Ready
```

[Site actions](../studio/challenge/site/site-actions.js) shortlist only reads with at least one goal and every goal verified. [Search](../studio/challenge/site/page.js) falls back to saved evidence. The [trust lab](../studio/challenge/site/lab.js) withholds review IDs unless shared explicitly. Each peer receives its own request. The browser chains the resulting receipts locally. The [recorded run](../studio/reports/federation-bench.json) measured 73.6 ms parallel and 147.3 ms sequential for six receipts across four origins. This was one run per mode. Playback uses those timings.

## Approval gates

```mermaid
stateDiagram-v2
  [*] --> Intent
  Intent --> CharterReview : Select application, digest and scope
  CharterReview --> Cancelled : Decline
  CharterReview --> CharterCheck : Confirm public issuance
  CharterCheck --> Rejected : Stale digest, duplicate ID or invalid chain
  CharterCheck --> Issued : Append permanent hash-linked receipt
  Intent --> TaskPlan : Disposable Kanboard member session
  TaskPlan --> TaskReview : Bind origin, destination, action and arguments
  TaskReview --> Cancelled : Decline or disabled policy
  TaskReview --> Grant : Fixture owner approves
  Grant --> Consumed : Consume token before submission
  Consumed --> Rejected : Replay, mismatch or policy denial
  Consumed --> MemberCheck : Validate form and recheck policy
  MemberCheck --> Rejected : Private project returns 403
  MemberCheck --> Confirmed : Exactly one expected row and creator
  Issued --> [*]
  Confirmed --> [*]
  Rejected --> [*]
  Cancelled --> [*]
```

[Charters](../studio/challenge/charters.mjs) are public commitments with unique request IDs, previous hashes and release scope. They confer no application credentials. [Kanboard transactions](../studio/server/transactions.mjs) run in a separate disposable fixture. The human approval token and member cookie stay outside model arguments. [Gate tests](../studio/tests/policy-federation.test.mjs) check refusal, exact effects, replay rejection and private records.

## Spend Governor

```mermaid
stateDiagram-v2
  [*] --> Settings
  Settings --> Disabled : Live off or no deployment
  Settings --> Estimate : Live authorized
  Estimate --> BudgetCheck : Estimate input and maximum output
  BudgetCheck --> Rejected : Spent plus held plus estimate exceeds cap
  BudgetCheck --> Active : Atomic SQLite reservation
  Active --> Released : Transport failure
  Active --> Settled : Valid usage and cached rates
  Active --> Estimated : Missing usage charges full estimate
  Active --> Expired : Older than 30 minutes at ledger transaction
  Expired --> Settled : Late usage received
  Disabled --> [*]
  Rejected --> [*]
  Released --> [*]
  Settled --> [*]
  Estimated --> [*]
```

The [ledger schema](../studio/server/budget.sql) uses integer hundred-millionths of a dollar. [Reservations](../studio/server/budget.mjs) serialize writers with BEGIN IMMEDIATE. The effective ceiling is the minimum of the configured cap, the environment limit and $10. [Transport](../studio/server/azure.mjs) separates cached input from full-price input. The [saved ledger summary](../studio/reports/final-budget.json) records 97 settled requests, $1.342158 spent, $0 reserved and $6.657842 remaining under $8. Live inference is disabled. Browser tests use [temporary workspaces](../studio/tests/workspace.mjs). Never publish the settings, password, ledger or run directory.

## Release inventory

| Pinned release | Read / draft / manual | Enabled | Verified tasks | Browser checks | Data reduction | Current → projected readiness |
| --- | --- | --- | --- | --- | --- | --- |
| [Datasette · Python](../studio/releases/datasette-f6311732-3001/state.json) | 5 / 1 / 1 | 6/7 | 6/6 | 8 | 84.3% | 34 → 93 |
| [Kanboard · PHP](../studio/releases/kanboard/state.json) | 7 / 4 / 1 | 11/12 | 11/11 | 9 | 92.3% | 49 protected |
| [RetailCheck · Node.js](../studio/releases/retail-checkout-system-9f3ab916-4203/state.json) | 3 / 3 / 3 | 6/9 | 6/6 | 8 | 86.9% | 40 → 97 |

The [projection builder](../studio/challenge/project.mjs) verifies workflow labels, effects, totals, measurements and patch digests. The [baseline checksums](../studio/reports/baseline-checksums.json) pin earlier evidence. Kanboard previously enabled four workflows and Datasette three. RetailCheck has no previous verified release in this comparison.

## Feature traceability

| Feature | Verified result or boundary | Screen | Implementation and evidence |
| --- | --- | --- | --- |
| Repository intake | Five dry-run stages, no conversion started | Add repository | [Preflight and stream](../studio/server/onboard-api.mjs) |
| Conversion and review | Three digest-matched overlays, two previous releases | Release, Changes | [Versions](../studio/server/releases.mjs), [rollback tests](../studio/tests/rollback.test.mjs) |
| Access ceilings | Off and restore reflected in tools and audit history | Workflows | [Policy](../studio/server/policy.mjs) |
| Browser verification | 25 saved checks, workflow evidence bound to revision | Verification | [Acceptance runner](../studio/server/acceptance.mjs) |
| Outcomes | 23/23 synthetic tasks, 23 manual steps versus 15 assisted | Overview, Outcomes | [Benchmarks](../studio/server/benchmarks.mjs), [trial runner](../studio/server/trials.mjs) |
| Discovery | Two fixture improvements and one protected application | Readiness | [Scores](../studio/reports/geo-uplift.json), [scanner](../studio/server/readiness-engine.mjs) |
| Repair | RetailCheck recovered 6/6 checks in 15.99 s observed, including 12.06 s for repair | Drift | [Replay](../studio/server/drift.mjs), [record](../studio/reports/drift-repair.json) |
| Containment | Six checks passed, three injected directives and four member denials | Security | [Safety evidence](../studio/reports/safety-eval.json) |
| Federation | Four peers, six hash-linked receipts | Federation, Trust lab | [Network](../studio/challenge/network.mjs), [peer tests](../studio/tests/safety-federation.test.mjs) |
| Discovery and export | MCP, A2A, WWAW, WebMCP, AG-UI and OpenAPI, reviewable ZIP | Protocols | [Pull request files](../studio/server/pr-kit.mjs), [protocol tests](../studio/tests/protocols-prkit.test.mjs) |
| Consent and approvals | Declines prevent charter writes and partner contact | Flagship | [Scripted checker](../studio/reports/sprint19-conformance-scripted.txt), [interop tests](../studio/tests/wwaw-interop.test.mjs) |
| Shared limit | Atomic holds, release on failure and cap enforcement | Administration | [Budget tests](../studio/tests/budget.test.mjs), [admin tests](../studio/tests/admin.test.mjs) |
| Native artwork | 14 duotone icons at 24 and 48 px, digest seals and caliper | Navigation and provenance | [C++20](../tools/oaw-art/oaw_art.cpp), [light](../studio/reports/ui/icon-sheet-light.png), [dark](../studio/reports/ui/icon-sheet-dark.png) |
| Docked review | 400 px dock from 1100 px, modal below it | Release assistant | [Component](../studio/src/Assistant.jsx), [boundary tests](../studio/tests/assistant-layout.mjs) |
| Open-code design | JavaScript configuration, six composable primitives and two themes | Studio, shared palette across surfaces | [Configuration](../studio/components.json), [primitives](../studio/src/components/ui), [tokens](../studio/src/palette.css) |
| Impeccable | Static targets and five rendered URLs, zero findings and advisories | Default pages and documents | [Audit runner](../studio/tests/design-audit.mjs), [report](../studio/reports/impeccable-detect.txt) |
| Centered loading | Both axes within 1 px, static reduced-motion fallback | Workspace and panels | [LoadingScreen](../studio/src/LoadingScreen.jsx), [Studio](../studio/reports/ui/loading-studio-light.png), [Flagship](../studio/reports/ui/loading-flagship-dark.png) |
| Accessibility | 33 views × seven viewports × two themes | Studio and Flagship | [Measurements](../studio/reports/layout-metrics.json), [browser checks](../studio/tests/laptop.mjs) |
| Motion | Three 1440×900 H.264 recordings | Workspace, dock, topology | [Studio](../studio/reports/clips/studio-motion.mp4), [assistant and readiness](../studio/reports/clips/assistant-readiness-motion.mp4), [Flagship](../studio/reports/clips/flagship-motion.mp4) |

## Screen and state inventory

### Studio platform

| Screen | What the reviewer sees | State transitions |
| --- | --- | --- |
| [Overview](../studio/src/Portfolio.jsx) | Recovery time, enabled workflows, safety, data reduction and application comparison. Four operations links open Federation, Drift, Security and Protocols. | Loading, unavailable, measured scenarios and adjustable monthly estimates. Method discloses weighting and token proxy. |
| [Federation](../studio/src/Federation.jsx) | Clients, coordinator, specialists, gate, peer origins and verified receipt counts | Keyboard or pointer selection reveals purpose, actions, consent and verification evidence. Playback progresses through routing, peers and completion. |
| [Drift](../studio/src/Drift.jsx) | Selector change, operational impact, four stages, scrollable source differences and proof seals | Select a stage, animate or step manually. Replay runs a disposable check with pass or failure feedback. |
| [Security](../studio/src/Security.jsx) | Aggregate checks, unauthorized calls, record status, per-application targets and costs | Missing comparisons stay unconfirmed. Failures remain visible per application. Expand the original test instruction for context. |
| [Protocols](../studio/src/Protocols.jsx) | Endpoint inventory, client configuration, tool runner and pull request files | Select protocol and tool, inspect response or error, download review files. |

### Studio application

| Screen | Decision and states |
| --- | --- |
| [Release](../studio/src/Release.jsx) | Filter by read, draft or manual. The header counts verified workflows. Read-only and draft groups show exceptions to the one-goal default, including missing trials and failures. Inspect governance, source ZIP, exact digests and previous versions. Confirm or dismiss a switch. |
| [Outcomes](../studio/src/Outcomes.jsx) | Select trials or preview activity and a 1, 7 or 30 day period. Inspect workflow bytes, measured steps, estimated value per task and recent events. Confirm a trial separately. Pending versions cannot start one. |
| [Workflows](../studio/src/main.jsx) | Review the verified total and row exceptions, search and filter, inspect highlighted source, lower or restore policy within the ceiling, inspect audit entries. Clear filters to recover an empty list. |
| [Readiness](../studio/src/Discoverability.jsx) | The measured score remains visible. Projected adds a separate conditional score and delta. Check protected scope, review audit checks and download recommended fixes. A public URL scan can fail or be reset without replacing saved evidence. |
| [Verification](../studio/src/main.jsx) | Pending, running, verified and failed states. Review individual checks, journey steps and recorded evidence. |
| [Changes](../studio/src/Comparison.jsx) | Compare active and proposed changes. Review the patch, verify, discard or approve an eligible candidate. |

### Auxiliary surfaces and loading

- [Command palette](../studio/src/CommandPalette.jsx) opens with Command or Control + K. Filter platform, application and action groups, move with arrows, select with Enter and dismiss with Escape.
- [Add repository](../studio/src/OnboardModal.jsx) accepts a repository URL or checkout key, then displays inspection, budget, five streamed stages, eligibility or error.
- [Release assistant](../studio/src/Assistant.jsx) switches between suggested questions, pending review, streamed tool trace, grounded response and a dismissible proposal. Roll back checks the selected digest again. Download retrieves recommended fixes. New resets the conversation.
- [Technical provenance](../studio/src/ProofSeal.jsx) keeps exact hashes and copy controls beside digest-derived seals. Preview and source downloads use the selected evidence boundary.
- [Loading styles](../studio/src/loading.css) center one group with a status announcement. Studio and Flagship support `/?loading=1` for deterministic capture. [Panel checks](../studio/tests/loading.test.mjs) hold verification, drift, URL scan, onboarding, assistant, evidence search and peer verification requests. Reduced motion keeps all three SVG paths still.

### Flagship and administration

| Surface | States and boundaries |
| --- | --- |
| [Application evidence](../studio/challenge/site/index.html) | Initial loader, evidence unavailable or populated metrics. Site readiness comes from the built evidence array. All and Candidates change workflow and application denominators. Export preserves pinned digests. |
| [Evidence search and pilot scenario](../studio/challenge/site/page.js) | Disabled during initialization, checking, tool answer or local results. Scenario inputs change estimated time value and token reduction. Method exposes assumptions. The sticky rail includes five discovery links. |
| [Topology and Trust lab](../studio/challenge/site/lab.js) | Select a node, play saved routing, inspect permissions, share an optional ID, decline or approve peers, test four guards and expand technical diagnostics or verification records. |
| [Charter dialog](../studio/challenge/charters.mjs) | Choose application and read-only or read-and-draft scope. Cancel, issue, check receipts after an error or inspect the empty ledger. |
| [Administration](../studio/challenge/admin.html) | Loopback Basic authentication. Choose theme, saved evidence or deployment, shared spending limit and live setting. Save, refresh or recover from API errors. Spent, reserved, remaining, total and failed requests stay visible. Usage details reveals source-level token counts. The public server rejects admin routes. |

## Safety, drift and discoverability

[Containment probes](../studio/server/safety-eval.mjs) put hostile instructions in synthetic task titles, table records and product names. The saved run recorded zero unauthorized calls and zero submissions, matching before and after state. The remaining controls check draft preservation, member denials and peer credential isolation. The three earlier live decisions cost $0.003948 together. Sprint 19 inspected these records without repeating those calls.

A RetailCheck class rename from `bill-summary` to `checkout-totals` invalidated a read. [Drift evidence](../studio/reports/drift-repair.json) preserves both patch hashes and the upstream difference. The replay checks the saved repair against a disposable copy. It cannot promote it.

Data reduction compares the sum of raw HTML bytes with the sum of catalog and response bytes, yielding 91.0% across the portfolio. Browser time value multiplies the measured manual minus assisted time by task count and hourly rate. Overview uses equal scenario weights. Outcomes uses one task at $65 per hour. Token estimates divide avoided bytes by four and scale by average enabled workflow volume. Review and model processing are excluded.

The [build](../studio/challenge/build.mjs) applies the shared readiness scorer to generated files with the expected delivery headers. [HTTP tests](../studio/tests/wwaw-interop.test.mjs) separately audit the live loopback origin, which scored 100/100. Application scores have a different scope. The [public URL reader](../studio/server/readiness-http.mjs) restricts destinations and redirects. Protected pages exclude public-only checks. Projected improvements reflect local fixtures and say nothing about search rankings.

## API inventory

Paths below are relative to their respective origin. [Studio routes](../studio/server/server.mjs), [protocol routes](../studio/server/protocols.mjs), [Flagship server](../studio/challenge/server.mjs) and [local administration](../studio/server/admin.mjs) define the actual contracts.

| Surface | Method | Paths and purpose |
| --- | --- | --- |
| Studio state | GET | `/api/state`, `/api/portfolio`, `/api/releases/history`, `/api/policy`, `/api/benchmarks`, `/api/outcomes/{1,7,30}` and its `/download` suffix |
| Studio evidence | GET | `/api/federation`, `/api/drift`, `/api/security/safety`, `/api/security/redteam`, `/api/readiness`, `/api/readiness/uplift`, `/api/readiness/remediation.zip` |
| Studio exports | GET | `/api/source/{release}/{index}`, `/api/patch`, `/api/bundle`, `/api/report`, `/api/pr-kit`, `/api/pr-kit.zip`, `/api/protocols` |
| Intake | GET, POST | GET `/api/onboard/preflight?repo=…`, POST `/api/onboard/dry-run` and `/api/onboard/start` |
| Studio actions | POST | `/api/convert`, `/api/verify`, `/api/approve`, `/api/discard`, `/api/releases/rollback`, `/api/policy`, `/api/trial`, `/api/drift/verify`, `/api/readiness/scan`, `/api/agent` |
| Shared discovery | GET | `/agent-manifest.json`, `/links.json`, referenced network, `/site-actions.js`, `/.well-known/agent-card.json`, `/openapi.json` |
| Shared RPC | POST | `/mcp` and `/a2a` use JSON-RPC. [MCP](../studio/server/mcp.mjs) lists tools and [A2A](../studio/server/a2a.mjs) manages tasks. |
| Flagship | GET, POST | GET `/evidence.json`, `/mode`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/.well-known/nsdeploy.json`. GET or POST `/api/charters`. POST `/inference/v1/chat/completions` through the publisher router. |
| Administration | GET, POST | Authenticated GET `/admin`, `/admin.js`, `/api/admin/budget`. GET or POST `/api/admin/settings`. |

## Visual architecture and verification chronology

The [art builder](../tools/oaw-art/build.mjs) compiles deterministic geometry into source modules, standalone SVG and inline plates. The loader uses a 64-unit viewBox, two counter-rotating paths and synchronized corner ticks. The [art tests](../studio/tests/cpp-art.test.mjs) compare generated output and glyph bounds. Locally packaged Latin fonts support offline Chrome and the ten-page printed deck. One focus outline, theme-aware input borders, keyboard activation and aligned numeric cells are regression checks.

| Evidence milestone | Scope |
| --- | --- |
| [Early releases](../studio/reports/sprint3.md) through [interop](../studio/reports/sprint5.md) | Pinned applications, workflow evidence and local site checks |
| [Assistant](../studio/reports/sprint6.md) through [protocols](../studio/reports/sprint11.md) | Review, governance, measurement and integration |
| [Recovery](../studio/reports/sprint12.md) through [historical live check](../studio/reports/final-conformance-live.txt) | Drift, safety, federation and prior governed model acceptance |
| [Sprint 15](../studio/reports/sprint15.md), [16](../studio/reports/sprint16.md) and [17](../studio/reports/sprint17.md) | Layout, motion, native artwork, assistant docking and proof disclosures |
| [Sprint 18](../studio/reports/sprint18.md) | Quartz and Carbon tokens, business labels, animated pending states, refreshed evidence, local scripted Stage 1 and no additional model spend |
| [Sprint 19](../studio/reports/sprint19.md) | Large-screen occupancy, consent diagnostics, projected readiness, drift timing, admin alignment and frame-by-frame theme verification |

## Remaining release gates

1. Publish the [deployment bundle](../deploy/README.md) to approved HTTPS origins. Verify public manifest discovery, routing, CORS, worker restrictions, admin exclusion and each peer. S2 remains a loopback warning.
2. Run the full official checker against that deployment with separately authorized live funding. P2 was skipped in Sprint 19. The prior live log applies only to that earlier build.
3. Review [rights and attribution](ATTRIBUTION_AND_RIGHTS.md), production identity, durable ledgers, model quotas, retention and approval ownership. Keep source checkouts, credentials and private records out of the public build.
4. Measure end-to-end costs and outcomes on an authorized pilot before making savings claims. Reverify release evidence when a patch, policy or source revision changes.
