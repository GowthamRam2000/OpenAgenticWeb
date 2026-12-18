# Sprint 3 measurements

Chrome 159.0.8154.60 ran against fresh disposable app copies. Each Azure task used a fresh browser context on its authorized screen. The model saw only tools for that screen. Reads required exact JSON plus independent fixture evidence. Drafts required the exact requested text and a single changed field.

| App | Attempted / verified / failed | Median payload reduction | Manual → structured steps | Tool calls | Cost USD | USD per verified task |
|---|---|---:|---:|---:|---:|---:|
| Kanboard | 11 / 11 / 0 | 92.25627313862609% | 8 → 6 | 3 | 0.029265 | 0.029265 / 11 |
| Datasette | 6 / 6 / 0 | 84.26488711892583% | 9 → 5 | 3 | 0.013344 | 0.002224 |
| RetailCheck | 6 / 6 / 0 | 86.89570616569368% | 6 → 4 | 3 | 0.013371 | 0.0022285 |

All 46 settled oaw-sol responses used low reasoning effort. The ledger counted 10,580 input tokens, zero cached tokens and 1,616 output tokens. [Budget checks](sprint3-budget.json) show $1.181991 → $1.237971, an increase of $0.055980 with no open reservations. Cost per verified task was $0.055980 / 23.

## Method and limits

- Each capability compares UTF-8 outer HTML against the complete registered catalog (names, descriptions and schemas as compact JSON) plus the tool result text. Fleet reduction was 91.02814579077199% by total bytes. Token estimates round bytes divided by four up. Actual Azure usage is separate.
- The paired journeys read two board titles and inspect a task, compare branch records and inspect a branch, or check a catalog barcode and billing shortcut. Both paths leave an unsubmitted draft. Count one step per visible value read, click, back action, field focus, text insertion or tool call. Both paths include navigation. Initial screen setup is excluded. All three journeys passed with unchanged business tables. The 23 → 15 steps include nine tool calls. Single-run timings measure automation on this machine.
- The initial Kanboard benchmark stopped with a WebMCP “Tool not found” error after navigation. Waiting for page load before invoking the next tool resolved it. The table uses the completed sequential rerun of all three benchmarks. No Azure trial was repeated.
- Enabled coverage grew from 7/19 across two baselines to 23/28 across three releases. Only Kanboard demonstrates role-based denial. Kanboard and Datasette have sealed rollback targets. RetailCheck has no previous release. All three demonstrate manual fallback.
- From Studio, run `for f in projects/*.json; do OAW_PROJECT="$f" node server/benchmarks.mjs; done` for zero-inference measurements. The paid runner is separate. Ledger reconciliation tests require the local outcomes and budget databases.
- The six requested test files passed 36/36. The isolated preview collector passed on all three profiles. Both GET endpoints returned 200. The production build passed with dependency directive warnings. Baseline checksums remained unchanged.
