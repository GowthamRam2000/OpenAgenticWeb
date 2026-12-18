# Sprint 4 readiness audit

Fresh disposable instances ran from the converted release archives. Both the archived and active patches matched each verified state SHA-256. Each release now carries its digest-bound readiness report.

| Release | Scope | Universal | Protocol | Score | Band |
| --- | --- | ---: | ---: | ---: | --- |
| Kanboard | Protected | 21/27 | 8/32 | 49/100 | Partly ready |
| Datasette | Public | 26/60 | 8/40 | 34/100 | Not ready |
| RetailCheck | Public | 32/60 | 8/40 | 40/100 | Partly ready |

The 19 checks use the requested AgentsReady-aligned weights. Protected scores normalize applicable points to 100. Kanboard showed authentication and noindex. No seeded record markers or entry-page record indicators were detected. Nine public discovery checks were excluded. This sample cannot prove absence of leakage across other routes.

The scanner inspects anonymous HTML and same-origin resources without executing remote code. WebMCP detection uses registration signatures or an actions module. Release starter skills additionally require browser evidence. The six-file ZIP is for human review only. No changes were published.

GET /api/readiness returns the active report and preview. POST /api/readiness/scan accepts a JSON URL and returns a preview with a temporary download link. GET /api/readiness/remediation.zip serves the active pack. Portfolio rows include readiness summaries.

From studio, repeat the release scan with `for f in projects/*.json; do OAW_PROJECT="$f" node server/audit-release.mjs || exit 1; done`.

The seven requested test suites passed 46/46. The complete fixture scored 100 and bare HTML scored 21. Vite built successfully in 743 ms with dependency directive warnings. Cumulative Azure spend stayed at $1.237971, a $0 increase.
