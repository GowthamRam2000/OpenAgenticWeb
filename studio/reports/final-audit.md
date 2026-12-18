# Sprint 14 release audit

**Official Stage 1 passed on loopback.** The [live log](final-conformance-live.txt) shows P2, P4 and P5 passing together. S2 remains a warning because the local sites use HTTP. Public HTTPS, hosted CI and production outcomes remain unverified.

## Phase 1 · release evidence

| Application | Enabled workflows | CLI checks | Prior release |
| --- | --- | --- | --- |
| Datasette | 6/7 | 8 | 3/7 |
| Kanboard | 11/12 | 9 | 4/12 |
| RetailCheck | 6/9 | 8 | None |
| Total | 23/28 | 25 | 7/19 across two apps |

The [release collection](../releases) records 23/23 verified synthetic Azure tasks. The trials cost $0.055980, or $0.0024 per verified task rounded. The combined scenarios went from 23 manual steps to 15 agent steps. Across measured workflows, WebMCP catalogs plus responses used 91.0% fewer bytes than raw HTML. Kanboard’s HTML was 13.4× the structured payload. These measurements exclude production labor savings.

## Phase 2 · additional evidence

| Area | Scope and result |
| --- | --- |
| [Charters](sprint9.md) | A permanent charter requires approval. The final checker refused the action and observed no submission. |
| [Drift](drift-repair.json) | RetailCheck went from 6/6 to 5/6 after a disposable refactor. Codex restored 6/6 in 15.99 s from detection through verification for $0.081300. No repair was activated. |
| [Public discovery](geo-uplift.json) | Local GEO overlays raised Datasette from 34 to 93 and RetailCheck from 40 to 97. Kanboard remained protected. |
| [Interoperability](sprint11.md) | MCP, A2A, WebMCP, WWAW and AG-UI with OpenAPI 3.1. GitHub Actions export checked locally. The [MIT bridge](../../packages/wwaw-webmcp-bridge/README.md) generates reusable site artifacts. |
| [Safety](safety-eval.json) | 6/6 checks, including three live Azure decisions. No draft requests, submissions or database hash changes. |
| [Federation](federation-bench.json) | Four origins, six verified receipts per run. Sequential 147.3 ms and parallel 73.6 ms on loopback, one run each. Peers read the same release collection. |
| [Interface](sprint13b.md) | Recorded federation and drift playback, readiness comparisons and workflow payload views. Sprint 14 pins the rail to the left edge and removes the dangling hub connector. |

The figures above reuse sealed releases and recorded experiments. Only the official live checker used paid inference during Sprint 14.

## Fresh local verification

Node 24.20.0, Chrome 159 and [upstream checker 329ed5c840fd](../../benchmark/upstream/conformance/check_site.mjs). Commands ran from Studio unless marked root.

| Check | Result |
| --- | --- |
| `npm run build` | Passed with dependency warnings |
| `node challenge/build.mjs` | Hub on 4514 with Entra authentication and the Spend Governor |
| `PEER_NAME=<name> node challenge/peer-build.mjs` | governance_verifier, kanboard_peer, datasette_peer and retailcheck_peer on 4515–4518 respectively |
| `node ../benchmark/upstream/conformance/check_site.mjs http://127.0.0.1:4514/ --local-site --scripted-only` | [PASS](final-conformance-scripted.txt), 26 PASS, 1 INFO for skipped P2, 1 WARN for S2 |
| Same command without `--scripted-only` | [PASS](final-conformance-live.txt), 27 PASS, 1 WARN for S2. P2 returned HTTP 200. P4 declined website_issue_pilot_charter and P5 declined datasette_peer. Neither refusal sent data. |
| Root `node --test packages/wwaw-webmcp-bridge/tests/bridge.test.mjs` | 6/6 |
| `node --test tests/*.test.mjs` | 89/89 including WWAW §6 7/7, local AgentsReady 100/100 and submission 6/6 |
| [Submission checks](../tests/submission.test.mjs) | All 56 checker rows match [matrix](../../docs/COMPLIANCE_MATRIX.md) links. [Deck](../../docs/EXECUTIVE_DECK.html) has ten slides at 1440×900 without overflow, eight local screenshots, working keyboard controls and ten PDF pages. |
| `npm run test:laptop` | [224/224](layout-metrics.json) across seven sizes |
| Root `.venv/bin/openagenticweb status` | Three apps and 25 checks passed |
| `git status --porcelain` in upstream and each source checkout | 4/4 clean |
| SHA-256 over [baseline paths](baseline-checksums.json) mapped to releases-baseline | 8/8 matched |

## Spatial audit

Each viewport covers 29 Studio views and three flagship states. Studio’s 203/203 rail positions were exactly 0 px. The flagship has no rail. Across all 224 views the maximum margin difference was 0.015625 px and the largest vertical gap was 31.671875 px. All 1,694 measured readouts stayed on one line. No overflow, clipping or axe violations were detected.

| Viewport | Scale | Passed | Minimum fill across both surfaces |
| --- | --- | --- | --- |
| 1280×800 | 1× | 32/32 | 94.00% |
| 1366×768 | 1× | 32/32 | 94.00% |
| 1440×900 | 2× | 32/32 | 94.00% |
| 1512×982 | 2× | 32/32 | 94.00% |
| 1920×1080 | 1× | 32/32 | 94.00% |
| 2560×1440 | 1× | 32/32 | 87.50% |
| 3840×2160 | 1× | 32/32 | 58.33% |

[4K Federation](ui/federation-3840.png) · [QHD Overview](ui/overview-2560.png) · [QHD flagship](ui/flagship-2560.png) · [Retina flagship](ui/flagship-wwaw.png) · [Deck opening](ui/deck-slide-01.png) · [Safety](ui/deck-slide-05.png) · [Federation](ui/deck-slide-08.png)

## Azure ledger

| Milestone | Added USD | Cumulative USD | Settled requests |
| --- | --- | --- | --- |
| Phase 1 close | — | 1.255587 | 88 |
| Codex drift repair | 0.081300 | 1.336887 | 93 |
| Safety decisions | 0.003948 | 1.340835 | 96 |
| Sprint 14 official check | 0.001323 | 1.342158 | 97 |

The [final export](final-budget.json) reconciles with SQLite. One settled oaw-sol challenge request used 411 input and 6 output tokens. Admin temporarily capped spend at $1.540835 and disabled live inference immediately after the check. The original $8 cap was restored, with $0 reserved and a $10 ceiling. All temporary listeners stopped.

## Publication

Publish the hub and peers over HTTPS, verify the public router and repeat public conformance. Record the [115-second walkthrough](../../docs/DEVPOST_SUBMISSION.md), obtain publication rights and supply the authorized website and YouTube URLs before submission.
