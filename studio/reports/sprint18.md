# Sprint 18 verification

17 December 2026 · [Architecture and state map](../../docs/ARCHITECTURE_STATE_MAP.md) · [Design system](../../DESIGN.md)

## Release evidence

- The production Vite and Flagship builds passed. Apple Clang built the native artwork with C++20, optimization and warnings as errors. Independent compilation reproduced all 14 duotone icons, the Orbital Caliper, seals and artwork. [Quartz sheet](ui/icon-sheet-light.png) · [Carbon sheet](ui/icon-sheet-dark.png)
- The bridge passed 6/6 tests. Studio passed 94/94 Node tests with no skips. Studio’s separate npm test browser workflow passed on all three applications, including mobile overflow checks. The deck test verified keyboard navigation, capture hashes, slide fit and ten printed pages.
- [Layout measurements](layout-metrics.json) cover 33 views at 1280×800, 1366×768, 1440×900, 1512×982, 1920×1080, 2560×1440 and 3840×2160 in both themes. All 462 checks passed with zero axe violations, no table errors and at least 24 px of text clearance. Minimum 4K horizontal fill was 86.78% in Studio and 80% on Flagship. Minimum measured control contrast exceeded 3.88:1. Single focus rings and both local admin origins passed. The assistant layout check passed at 390, 1099 and 1100 px.
- [Impeccable report](impeccable-detect.txt) contains empty result arrays and exit 0 for the combined static targets, live Studio, live Flagship, authenticated admin, executive deck and pilot economics. No rules or advisories were disabled. Static JavaScript and CSS receive pattern checks. The live scans cover the default rendered pages at the detector’s default viewport. A local read-only proxy supplied disposable admin authentication.
- AgentsReady scored 100/100 over loopback HTTP. The pinned upstream checkout uses a modular runtime directory. Interop tests compared the complete directory byte for byte. The [scripted checker](sprint18-conformance-scripted.txt) returned Stage 1 PASS with 26 passes including R1, P4 and P5. S2 warned about loopback HTTP. P2 was skipped deliberately.
- The real settings and SQLite totals were read without a live request. Live inference remained off with an $8 limit, 97 settled requests, $1.342158 cumulative spend, $0 reserved and $6.657842 remaining. Sprint spend was $0. Browser runs used disposable settings and ledgers.

## Loading and motion

Across 28 full-screen cases, the maximum absolute offset was 0.0078125 CSS px on either axis. No overflow or axe violations were observed. [Studio light](ui/loading-studio-light.png) · [Studio dark](ui/loading-studio-dark.png) · [Flagship light](ui/loading-flagship-light.png) · [Flagship dark](ui/loading-flagship-dark.png)

The [pending-action test](../tests/loading.test.mjs) intercepted seven requests and checked both axes and zero animations with reduced motion. The motion recordings use the deterministic loading query to keep the real boot component visible. The preview duration does not represent measured load time.

| Recording | Duration | ffprobe |
| --- | --- | --- |
| [Studio](clips/studio-motion.mp4) | 11.00 s | H.264, 1440×900, yuv420p |
| [Assistant and readiness](clips/assistant-readiness-motion.mp4) | 9.08 s | H.264, 1440×900, yuv420p |
| [Flagship](clips/flagship-motion.mp4) | 10.40 s | H.264, 1440×900, yuv420p |

## Reproduction

Run the bridge package’s npm test separately. From Studio, with dependencies installed, the upstream checkout pinned, Chrome and ffmpeg available, run the following commands. Refresh the deck manifest only when its reviewed inputs change.

```sh
npm run build:art
npm run build
node tests/icon-sheet.mjs
npm test
node tests/laptop.mjs
node tests/assistant-layout.mjs
node tests/design-audit.mjs
node tests/record-clips.mjs
node --test --test-concurrency=1 tests/*.test.mjs
```

The [Flagship guide](../challenge/README.md) describes the scripted checker. Use a temporary settings path and SQLite database, and keep the scripted-only flag.
