# Sprint 16

Apple Clang 21 compiled the standard-library generator with `-std=c++20 -O2 -Wall -Wextra -Werror`. Repeated runs matched byte for byte. Six distinct release, baseline and repair digests produced six distinct paths. The zero digest and its 256 single-bit variants produced 257 unique paths. Saxes parsed the SVGs. The cover is 2,384 bytes.

The active release, history, rollback and drift views display 22 px seals. These visualize existing SHA-256 values. They do not authenticate a release. The build embeds the cover in the source deck and creates a standalone copy under `runs` with all eight screenshots and the licensed font. The standalone copy loaded with one request and printed ten pages.

## Critic Pass 2

- Studio and Flagship admin pages share the pre-paint theme script, saved preference, system setting and palette. Both passed axe in Light and Dark using a disposable ledger.
- Control borders measured 4.07:1 and 4.37:1 against Light and Dark surfaces. Unearned dial ticks measured 3.61:1 and 4.03:1.
- Command, workflow and audit inputs each showed one outer focus ring. The Release assistant dialog and close button use consistent names. The composer received focus on open.
- Rendered right edges of right-aligned table cells stayed within 1.5 px across rows.

## Verification

Production build, 6 bridge tests and 91 Studio tests passed. [Layout metrics](layout-metrics.json) cover 32 states at seven sizes in two themes. All 448 checks passed with zero axe violations, including the dark command palette and assistant. Minimum text clearance was 24 px. At 4K, Studio filled 86.8% of the pane and Flagship filled 80% of the viewport.

The drift replay now synchronizes the three browser clocks to prevent a one-second difference in RetailCheck’s timestamp from failing the full text comparison. A repeat suite encountered a transient tar pipe error during snapshot extraction and was rerun.

AgentsReady scored 100/100. The built runtime matched upstream byte for byte. Upstream Stage 1 passed with `--local-site --scripted-only`, including R1, P4 page.asks and P5 page.partner. S2 warned about loopback HTTP. Live P2 was skipped. Azure spend stayed at $1.342158 with $0 reserved.

## Retina captures

[Release](ui/kanboard-release.png) · [Dark release](ui/kanboard-release-dark.png) · [Drift](ui/drift-dark.png) · [Commands](ui/command-palette-dark.png) · [Assistant](ui/assistant-dark.png) · [Admin](ui/admin-light.png) · [Dark admin](ui/admin-dark.png) · [Flagship](ui/flagship-wwaw.png) · [Dark Flagship](ui/flagship-dark.png) · [Deck cover](ui/deck-slide-01.png)
