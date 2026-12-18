# Sprint 13.5

Studio and Flagship now replay the saved 73.6 ms parallel run at inspection speed. The four-stage drift replay uses the recorded diffs. Readiness previews compare saved checks for Datasette (34 to 93) and RetailCheck (40 to 97). Hovering or focusing a workflow changes the payload bars.

Overview models 266,133,152 avoided tokens at 50,000 runs per month. The estimate uses the measured 91.0% byte reduction, one average enabled workflow per run and four bytes per token. The measured cost of $0.0024 per verified task is separate.

## Verification

- Production build passed. Bridge passed 6/6 and Studio passed 88/88.
- Playwright checked 32 states per viewport at 1280×800, 1366×768, 1440×900 at 2×, 1512×982 at 2×, 1920×1080, 2560×1440 and 3840×2160. All 224 passed with zero horizontal overflow, clipping or axe-core violations. The wide checks enforce the 1920 px Studio and 1800 px Flagship widths within 2%, plus a Studio rail gap below 64 px. The 4K pass used reduced motion.
- Local AgentsReady scored 100/100. Upstream Stage 1 passed with `--local-site --scripted-only`, including R1, P4 and P5. The runtime matched upstream byte for byte. S2 warned about loopback HTTP. P2 skipped live inference.
- Azure stayed at $1.340835 across 96 settled requests, with $0 reserved.

## Captures

[Overview](ui/overview.png) · [Portfolio alias](ui/portfolio.png) · [Federation](ui/federation.png) · [Drift](ui/drift.png) · [Datasette readiness](ui/datasette-readiness.png) · [Kanboard outcomes](ui/kanboard-outcomes.png) · [Flagship](ui/flagship-wwaw.png)

[QHD Overview](ui/overview-2560.png) · [QHD Flagship](ui/flagship-2560.png) · [4K Federation](ui/federation-3840.png)
