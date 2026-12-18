# Sprint 10 · WebMCP repair and readiness

## RetailCheck

A disposable frontend refactor renamed the bill summary container. Chrome verified 6/6 tools before the change and 5/6 afterward. Only `read_bill_summary` declined, returning “The billing totals are not visible.” Detection took 3,667.529 ms including disposable setup and verification.

Ephemeral Codex through the governed Azure `oaw-sol` relay changed one selector in 12.062015959 s. From detection to verified recovery took 15.986517208 s. Chrome passed 6/6 again. Off-screen refusal, draft protection, manual fallback and database hash checks passed. A zero-LLM replay reproduced the break and repaired patch digest. No repair was activated.

Five settled requests used 59,938 input tokens including 46,604 cached, and 423 output tokens. The repair cost $0.081300. Cumulative spend moved from $1.255587 to $1.336887 with $0 reserved. [Repair evidence](drift-repair.json) includes both diffs and ledger IDs. [Budget export](final-budget.json) covers all 93 settled requests.

## Anonymous readiness

The same auditor measured Datasette at 34 → 93 and RetailCheck at 40 → 97 out of 100 on disposable loopback instances. Both reached Agent-ready. The overlay served generated pack files and merged head metadata. This measures discovery checks only. The A2A URL remains a review placeholder. Kanboard received no public overlay. Authentication and noindex held, with no record indicators or matches for three private markers. [Per-check results](geo-uplift.json)

## Reproduction

From the Studio directory, run `node server/geo-uplift.mjs` to refresh the audits. Run `OAW_PROJECT=projects/retail-checkout-system-9f3ab916-4203.json node server/drift.mjs` for free replay. Only the explicit CLI flag `--repair` requests a new paid repair. The same-origin JSON POST endpoint `/api/drift/verify` always replays saved evidence.

Bridge tests passed 6/6 and Studio tests passed 75/75. The production build succeeded with dependency directive warnings.
