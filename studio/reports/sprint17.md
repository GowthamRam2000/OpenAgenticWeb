# Sprint 17

Apple Clang 21 compiled the artwork generator with `-std=c++20 -O2 -Wall -Wextra -Werror`. It emits 14 pairs of facet and stroke paths. The [Light](ui/icon-sheet-light.png) and [Dark](ui/icon-sheet-dark.png) sheets render the production component at 24 and 48 px. Run `node tests/icon-sheet.mjs` to refresh them.

The [Release assistant](ui/assistant-docked-light.png) docks at 400 px on screens at least 1100 px wide. Smaller screens use a modal drawer. The [approval card](ui/assistant-active-dark.png) shows the target before approval. Release and patch disclosures retain exact digests, copy controls and proof seals. Default [Overview](ui/overview.png), [Release](ui/kanboard-release.png) and [Flagship](ui/flagship-wwaw.png) views have source and rendered-text checks for technical identifiers.

## Verification

- Production build, 6 bridge tests and 93 Studio tests passed.
- [Layout measurements](layout-metrics.json) cover 33 views at seven sizes in Light and Dark. All 462 checks passed with zero axe violations, no table alignment errors and 24 px minimum text clearance. Minimum 4K coverage was 86.8% for Studio and 80% for Flagship.
- Both admin pages passed axe in both themes. Additional checks at 390, 1099 and 1100 px passed in both themes. RetailCheck showed no baseline. Keyboard submission, reset, Escape and tab navigation while docked passed.
- AgentsReady scored 100/100. The built runtime matched upstream byte for byte. Upstream Stage 1 passed 26 checks including R1, P4 page.asks and P5 page.partner. S2 warned about loopback HTTP. Scripted mode skipped live P2.
- Azure spend stayed at $1.342158 with $0 reserved. Browser runs used disposable settings and ledgers.

## Recordings

Run `node tests/record-clips.mjs` from Studio. Playwright recorded native video and ffmpeg transcoded it to H.264. ffprobe confirmed 1440×900 and yuv420p for each clip.

| Clip | Duration |
| --- | ---: |
| [Studio](clips/studio-motion.mp4) | 11.52 s |
| [Assistant and readiness](clips/assistant-readiness-motion.mp4) | 9.44 s |
| [Flagship](clips/flagship-motion.mp4) | 9.48 s |
