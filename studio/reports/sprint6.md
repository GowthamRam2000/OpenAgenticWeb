# Sprint 6 verification

Portfolio shows 23/28 enabled workflows against a 7/19 baseline, 23/23 verified synthetic tasks, 91.0% payload reduction and $0.0024 per verified task. RetailCheck has no baseline. Protected readiness scores use applicable points.

The assistant streams six evidence inspections and chunked answers. Export and rollback require approval. Browser tests dismissed both rollback prompts, downloaded the approved ZIP and intercepted an approved rollback POST to check its digests. Rollback tests used disposable release copies.

## Verification

- Production build passed. All 63 requested Node tests passed, including 7/7 WWAW §6 checks. AgentsReady scored 100/100.
- Upstream Stage 1 passed locally with `--scripted-only`. The [live pass](flagship-conformance-live.txt) is from Sprint 5. No live inference ran this sprint. Azure spend stayed at $1.254711 with no funds held.
- Browser plugin not available. The Playwright runner used Chrome and axe-core on 21 views at each of 1280×800, 1366×768, 1440×900 @2x, 1512×982 @2x, 1920×1080 and 2560×1440. All 126 checks passed with zero horizontal overflow, detected clipping or axe violations.
- CopilotKit flagged self-managed agents as requiring a production license. Testing used the local Studio.
- [Eight captures](ui/) use 1440×900 @2x. The laptop runner starts isolated Studio and flagship servers with live inference disabled.

## Microcopy

| Before | After |
| --- | --- |
| View workflows | Workflows |
| View outcomes | Outcomes |
| Show checks | Checks |
| Review discoverability | Readiness |
| Show candidates | Candidates |
| Trust and interoperability lab | Trust lab |
| Which workflows require approval? | e.g., Datasette readiness gaps |
| Which workflows still need a person? | e.g., Kanboard manual workflows |
| Project summary | First workflow label for the selected application |
