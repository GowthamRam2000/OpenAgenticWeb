# Sprint 19 verification

18 December 2026 · Critic Pass 3 against `9aa2f2d` · [Architecture and state map](../../docs/ARCHITECTURE_STATE_MAP.md)

## Release blockers

| ID | Change and evidence |
| --- | --- |
| P1-1 | [Overview](ui/overview-2560.png) adds four operations links beneath the token estimate. The [Federation matrix](ui/federation-3840.png) shows each endpoint, capabilities, approval boundary and successful receipts from the recorded parallel chain. Governance, Kanboard, Datasette and RetailCheck account for 2, 2, 1 and 1 respectively. [Flagship](ui/flagship-2560.png) balances the evidence table with a sticky rail and five discovery links. |
| P1-2 | [Trust lab](ui/flagship-guards-dark.png) counts actual consent, origin, cycle and quota outcomes. Raw diagnostics and malformed-network validation stay collapsed. An injected unexpected acceptance and unrelated transport error produced two failures. |
| P1-3 | [Readiness](ui/datasette-projected.png) keeps the measured 34/100 and Not ready status visible alongside a conditional 93/100 and +59 points. RetailCheck retains 40/100 alongside a projected 97/100. |
| P1-4 | [KPI captions](ui/overview.png) describe RetailCheck restoration, three applications and five manual workflows, access and instruction checks, and HTML to structured calls. The operations links carry four peers, 73.6 ms parallel, six receipts and five open protocols. |
| P1-5 | [Drift](ui/drift.png) explains the change from section.bill-summary to section.checkout-totals. The read_bill_summary failure reduced coverage from 6/6 to 5/6. Repair took 12.06 s within 15.99 s observed recovery to 6/6, with records unchanged. Both diffs preserve relative indentation and scroll horizontally. They stack through 1400 px. |

## Design and usability

| ID | Result |
| --- | --- |
| P2-1 | [Inspector](ui/federation.png) sizes independently and shows node purpose, verification context, actions, consent and receipt scope. Local nodes report run-wide peer evidence. |
| P2-2 | [Workflows](ui/kanboard-workflows.png) reports 11/11 verified once, labels each verification icon for screen readers and names exceptions. |
| P2-3 | [Release](ui/kanboard-release.png) groups seven read-only workflows and four drafts. Rows show exceptional goal counts, failures or missing trials. |
| P2-4 | [Commands](ui/command-palette.png) groups Platform, Applications and Actions. A bottom focus line follows the rounded search field over an unblurred scrim. |
| P2-5 | [Light](ui/admin-light.png) and [dark](ui/admin-dark.png) admin checks on both origins found one checkbox text line and 0 px spread across five value tops. |
| P2-6 | [URL audit](ui/datasette-readiness.png) keeps its label next to the field and Run audit control. |
| P2-7 | The [Flagship recording](clips/flagship-motion.mp4) shows Cancel followed by Issue charter on the right over an unblurred scrim. |
| P2-8 | The recorder sets the theme before navigation. All three first frames show centered calipers. The automated check rejects blank openings and tests decoded frame luminance throughout. |
| P2-9 | [Slide 4](ui/deck-slide-04.png) separates observed recovery and repair. Slide 6 identifies projections. Screenshots 01, 04, 05 and 08 were regenerated with the [capture manifest](ui/deck-captures.json). |

## Measurements

[Layout data](layout-metrics.json) covers 33 views at seven sizes in two themes. All 462 checks passed with zero axe violations, zero table errors, aligned numeric edges and 24 px minimum text clearance. All 28 loader checks passed with at most 0.0078125 CSS px displacement per axis. Four admin checks passed. Assistant docking checks passed at 390, 1099 and 1100 px.

The [layout runner](../tests/laptop.mjs) requires at least 85% vertical reach for each large-screen surface, the Flagship rail and the inspector. Vertical reach is the last section’s bottom divided by viewport height, capped at 100%. Inspector utilization measures the last content edge relative to its own card. The 12 page measurements and four checks each for rail and inspector passed. Both themes gave identical results.

| Width × height | Overview | Federation | Flagship | Flagship rail | Inspector |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2560 × 1440 | 88.38% | 91.13% | 100% | 100% | 94.17% |
| 3840 × 2160 | 85.32% | 89.23% | 100% | 95.00% | 93.66% |

The [recorder](../tests/record-clips.mjs) verified H.264, 1440×900 and yuv420p with ffprobe. All 765 frames passed theme checks. The loader preview is deliberately held for demonstration.

| Recording | Theme | Duration | Frames |
| --- | --- | ---: | ---: |
| [Studio](clips/studio-motion.mp4) | Carbon | 11.08 s | 277 |
| [Flagship](clips/flagship-motion.mp4) | Carbon | 10.44 s | 261 |
| [Assistant and readiness](clips/assistant-readiness-motion.mp4) | Quartz | 9.08 s | 227 |

## Release checks

- Studio production and Flagship public builds passed. The public build used example HTTPS origins. Bridge passed 6/6, Studio passed 95/95 with no skips and the separate npm browser workflow passed on all three applications. The deck test checked keyboard controls, slide fit, capture hashes and ten printed pages.
- [Impeccable](impeccable-detect.txt) returned [] and exit 0 six times with advisories enabled. The combined static scan and rendered Studio, Flagship, authenticated local admin, executive deck and pilot economics pages all passed. The live detector checks default views.
- AgentsReady scored 100/100 on loopback. [Scripted Stage 1](sprint19-conformance-scripted.txt) passed 26 checks including R1, P4 and P5. S2 warns about loopback HTTP. P2 was skipped to avoid live inference. The pinned upstream uses a modular runtime. Interop compared the built runtime recursively, byte for byte.
- Disposable ledgers and settings isolated browser and audit runs. Live inference stayed off. The real ledger retained 97 settled requests, $1.342158 spent, $0 reserved and $6.657842 remaining under the $8 cap. Sprint spend was $0. Its SHA-256 remained `192e4e5e02762c9970293eb569241cbc64f47bbe8657f633767bd10f9a13138a`.
