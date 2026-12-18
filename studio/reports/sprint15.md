# Sprint 15

Studio and Flagship share four OKLCH surface levels, an open-ring mark and a Light, Dark or System preference saved per origin. Both pages resolve the theme before paint. Studio permits its inline bootstrap through a SHA-256 content security policy hash.

## Critic Pass 1

- P0-01 and P0-03. Security derives the status icon, color and count from checks. Access controls use stable IDs or keys, with legacy names for the saved report and a fallback for unknown checks. Browser tests inject failures and reorder checks.
- P0-02. Workflow headers and cells share column names. The 390 px regression checks Workflow, Ceiling and Policy together.
- P0-04. Slides 01, 04, 05 and 08 have fresh captures. The [capture manifest](ui/deck-captures.json) ties numbers and titles to the HTML, source screenshots and saved PNGs. The deck test verifies keyboard navigation and ten print pages.
- P1 and P2. Numeric columns, aligned timing and access rows, responsive charts, stack glyphs, charter and repository illustrations, the vector cover and revised labels are in place. Keyboard and motion changes cover command selection, deck controls, graph focus and timing, row presses, drift stepping and changed readiness ticks.

## Verification

The production build passed. All 6 bridge tests and 89 Studio tests passed. The [layout results](layout-metrics.json) cover 32 states at 1280×800, 1366×768, 1440×900 at 2×, 1512×982 at 2×, 1920×1080, 2560×1440 and 3840×2160. Across 448 theme checks there were zero axe-core violations, clipping, overflow, wrapped metrics or table alignment failures. Minimum adjacent text clearance was 24 px. Flagship measured 36 px from Payload reduction to Readiness at every width. At 4K Studio used 86.8% of the available pane and Flagship used 80% of the viewport.

The local AgentsReady-aligned audit scored 100/100. The generated runtime matched upstream byte for byte. Upstream Stage 1 passed with `--local-site --scripted-only`, including R1, P4 and P5. S2 warned about loopback HTTP. P2 live inference was skipped. The read-only Azure ledger showed $1.342158 spent and $0 reserved before and after verification.

[Light overview](ui/overview.png) · [Dark overview](ui/overview-dark.png) · [Flagship](ui/flagship-wwaw.png) · [Dark Flagship](ui/flagship-dark.png) · [QHD](ui/overview-2560.png) · [4K](ui/federation-3840.png) · [Deck cover](ui/deck-slide-01.png) · [All captures](ui/)
