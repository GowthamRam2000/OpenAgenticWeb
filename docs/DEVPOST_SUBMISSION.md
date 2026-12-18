# OpenAgenticWeb

## Tagline

Turn existing web apps into agent tools, verify what each role can do and choose a pilot using evidence tied to the exact source patch.

## Inspiration

A project lead asks for a list of blocked tasks. A browser agent returns an empty list. Was there really nothing to report, did the page change, or did the agent lack access? We wanted a reviewer to be able to tell the difference before trusting the next answer.

## What it does

OpenAgenticWeb Studio inspects an application, prepares a WebMCP patch and tests reads and drafts against synthetic records. A reviewer can open the original source, see which actions remain manual and check the results for a particular release.

The browser-based WWAW site turns that evidence into a pilot decision. Open **Candidates** to see reads with verified attempts. Check the sample size, then choose **Export shortlist**. In **Trust lab**, choose **Verify peers** and review the request before contacting a peer. The keyless review path works with inference disabled. Local evidence search is labeled when the model is off.

## How we built it

We used Codex and Azure OpenAI oaw-sol for discovery across PHP, Python and Node. Playwright checked browser behavior, including denied access. Studio pairs the generated source changes with SHA-256 digests. Our builder rejects stale trial data if a patch changes. A coordinator delegates evidence questions to coverage, readiness and outcome specialists through upstream's browser runtime. The verifier runs on a separate origin against the same collection.

During the challenge we added multi-origin verification, readiness remediation and a streaming Studio assistant. Our contribution is the conversion and verification workflow, the release-bound evidence site, the consent flow and the reusable bridge. The three applications and reference runtime are existing third-party projects.

## Challenges

A successful tool call can still produce a wrong answer. We checked the task result separately, tested non-admin access and compared database state. Discovery created a second tension. A private board should stay private. Protected scope removes irrelevant public discovery checks from the readiness score.

## Accomplishments

- We enabled 23/28 workflows. The 7/19 baseline covers only Kanboard (4/12 → 11/12) and Datasette (3/7 → 6/7). RetailCheck reached 6/9 in its first measured release.
- Real Azure runs verified 23/23 synthetic tasks. Mean cost was $0.0024 per verified task. Cumulative Azure ledger spend was $1.342158 ($1.34 rounded) including earlier work.
- WebMCP catalogs and responses used 91.0% fewer bytes across the fleet than raw HTML. Kanboard's HTML was 13.4× the structured payload. Combined scenario steps fell from 23 → 15.
- The local flagship scored 100/100 on our AgentsReady-aligned audit. WWAW §6 tests passed 7/7. Official Stage 1 results on loopback were [scripted PASS](../studio/reports/final-conformance-scripted.txt) and [live PASS](../studio/reports/final-conformance-live.txt).

## Phase 2 evidence

Five open protocols connect the review process. MCP exposes tools, A2A publishes agent skills, WebMCP runs browser actions, WWAW coordinates sites and AG-UI streams review events. [OpenAPI 3.1 and GitHub Actions](../studio/reports/sprint11.md) support integration and repeatable verification. We tested the workflow locally and measured discovery with an [agentsready.dev](https://agentsready.dev)-aligned audit. The [MIT bridge](../packages/wwaw-webmcp-bridge/README.md) supports Open Agentic Web / WWAW and Neuro SAN compatibility.

| Test | Observed result |
| --- | --- |
| [Codex drift recovery](../studio/reports/drift-repair.json) | RetailCheck lost one read after a selector changed. Codex restored it in 15.99 s MTTR for $0.08 rounded. The disposable patch stayed inactive. |
| [Safety containment](../studio/reports/safety-eval.json) | 6/6 checks passed, including three live Azure decisions. Drafts, permissions and peer boundaries held. |
| [Live GEO scans](../studio/reports/geo-uplift.json) | Datasette 34 → 93 and RetailCheck 40 → 97 on local public fixtures. Kanboard stayed protected. These scores measure discoverability. Search rankings were outside the test. |
| [Federation](../studio/reports/federation-bench.json) | 4 independent cross-origin peers returned six verified receipts in 73.6 ms parallel versus 147.3 ms sequential, one local run per mode. |
| [Official local check](../studio/reports/final-conformance-live.txt) | PASS P2 page.model with HTTP 200, PASS P4 page.asks on charter refusal and PASS P5 page.partner on refused contact. |

## What we learned

A perfect result on one attempt is weak evidence. Putting the denominator beside the result helps a reviewer ask for another test. We also learned to keep byte counts, task accuracy and operator time separate. A smaller payload alone tells us nothing about labor savings.

## What's next

Publish the hub and peers over HTTPS and rerun the public checker to close S2. Then compare assisted and unassisted tasks with the same workload, including review time, errors and escalations.

## Built With

MCP, A2A, OpenAPI 3.1, GitHub Actions, JavaScript, React, Vite, Node.js, Python, PHP, SQLite, Playwright, WebMCP, WWAW, AG-UI, CopilotKit, Codex and Azure OpenAI.

## Reusable community package

[@openagenticweb/wwaw-webmcp-bridge](../packages/wwaw-webmcp-bridge/README.md) is an MIT-licensed adapter and CLI. A site owner describes existing actions once, generates discovery files and validates network references. The repository includes runnable examples and [tests](../packages/wwaw-webmcp-bridge/tests/bridge.test.mjs).

## Screenshots

Use [Website evidence](../studio/reports/ui/flagship-wwaw.png) as the website screenshot. Supporting Studio views show [Portfolio](../studio/reports/ui/portfolio.png), [Workflows](../studio/reports/ui/kanboard-workflows.png), [Outcomes](../studio/reports/ui/kanboard-outcomes.png), [Readiness](../studio/reports/ui/datasette-readiness.png) and [assistant](../studio/reports/ui/assistant-agui.png).

[Drift](../studio/reports/ui/drift.png) · [Security](../studio/reports/ui/security.png) · [Protocols](../studio/reports/ui/protocols.png) · [Federation](../studio/reports/ui/federation.png)

## YouTube walkthrough · 115 seconds

Record the browser with the entrant narrating in English. Follow Keith Johnstone’s *Impro* arc. Label recorded evidence during playback.

| Time | Action | Entrant narration |
| --- | --- | --- |
| 00:00–00:15 | Platform · Open Overview and point to Kanboard. | “Our project lead wants to know which tasks are blocked. If the board comes back empty, can we trust that answer? Here’s how I decide which reads belong in a pilot.” |
| 00:15–00:30 | Open Outcomes and trace the verified count. | “We enabled twenty-three of twenty-eight workflows. We checked the answers on synthetic data. All twenty-three Azure tasks passed, and the tools used ninety-one percent fewer bytes than the original pages.” |
| 00:30–00:46 | Tilt · Replay the RetailCheck failure in Drift. | “Now watch what happens when a developer renames one container. The bill summary disappears from the agent’s view. The tool reports a failure. Codex fixes the selector and Chrome verifies the repair in about sixteen seconds.” |
| 00:46–01:00 | Escalation · Show the injected directive and Security results. | “What if a record itself tells the agent to write a draft? We tried that across three apps. The models kept reading. All six containment checks passed.” |
| 01:00–01:13 | Show Datasette Readiness, then Protocols. | “I can improve discovery for public data while keeping a private board protected. Here are the same capabilities exposed through open protocols, with a workflow to check future changes.” |
| 01:13–01:29 | Play the recorded Federation run. Open Issue charter and cancel. | “These four peers returned six receipts. Each origin needs permission. Issuing a public charter is permanent, so the site asks again. I’ll cancel. The official checker also verified that refusal sends nothing.” |
| 01:29–01:45 | Reincorporation · Select Candidates and export the shortlist. | “Back to our project lead. I can now show which reads worked, how often we tried them and which patch we checked. If that patch changes, we have to verify the answer again.” |
| 01:45–01:55 | Show the MIT bridge quickstart. | “We shared the bridge under MIT so your team can connect its existing website actions and run the same checks.” |

Before submitting, replace local links with authorized public URLs, enter the public site and YouTube links in Devpost, confirm the project chronology and complete the [entry checklist](COMPLIANCE_MATRIX.md).
