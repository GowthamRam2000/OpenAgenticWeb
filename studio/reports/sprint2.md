# Sprint 2 verification

Chrome 159.0.8154.60 with WebMCP and ModelContextTesting. Each enabled tool passed in a real browser. Counts in the Checks column are acceptance groups. Token columns show input, cached input and output. Cached input is included in input.

|App and revision|Runtime|License|Enabled before → after|Checks|Patch SHA-256|Run|Input|Cached|Output|
|---|---|---|---|---|---|---|---:|---:|---:|
|[Datasette](https://github.com/simonw/datasette) `f631173233e81f74fd8cce9136765fb24bf7fa4b`|Python 3.14.7|[Apache-2.0](https://github.com/simonw/datasette/blob/f631173233e81f74fd8cce9136765fb24bf7fa4b/LICENSE)|3/7 → 6/7|8 passed|`bce0a8908d5cc674797b20153c74a1dbf74b0ae1d726133a22247df35d1c4278`|4202|446952|407330|12589|
|[Kanboard](https://github.com/kanboard/kanboard) `e518e43787de3a9f82b9341f35660dc12b86b22f`|PHP 8.4.28|[MIT](https://github.com/kanboard/kanboard/blob/e518e43787de3a9f82b9341f35660dc12b86b22f/LICENSE)|4/12 → 11/12|9 passed|`0043a8117e0019d6633b9d6a3d32ade765b3846a720d7138fb1f0c01d0179651`|4201|173144|141760|8106|
|[RetailCheck](https://github.com/Vigneshwaran-NM/retail-checkout-system) `9f3ab91621ec0fa4bd6dfffdd5aa5c5c3718afc2`|Node 24.20.0|[MIT](https://github.com/Vigneshwaran-NM/retail-checkout-system/blob/9f3ab91621ec0fa4bd6dfffdd5aa5c5c3718afc2/LICENSE)|New → 6/9|8 passed|`563c5c6b327b99888374b946bf63840a30e1757f26bc0e7bd5291dcc869d2181`|4203|130965|103602|5796|

All 36 settled oaw-sol requests reconcile to the runs above. [Full budget summary](sprint2-budget.json) records $1.181991 spent and $0 reserved.

RetailCheck is the upstream Retail Store Checkout & Billing System, copyright © 2026 Vigneshwaran NM. Its 16-file checkout has no package manifest. The generated recipe supplies pinned dependencies and replaces the bundled database in a disposable copy. The browser checks cover products and billing. The sales dashboard stays manual.

All eight baseline checksums matched. The catalog served three verified profiles. The history and rollback APIs restored both earlier releases and reactivated the exact promoted digests. Original trial reports remain in the baseline and history directories. No new model trials were run.

## Datasette

[Run](../releases/datasette-f6311732-3001/run.json) · [Prompt](discovery-4202.txt) · [Usage](../releases/datasette-f6311732-3001/usage.json) · [Evidence](../releases/datasette-f6311732-3001/state.json) · [Patch](../releases/datasette-f6311732-3001/conversion.patch)

- Original and converted views match
- Only approved tools registered
- Off-screen tools declined
- Public records match the original application
- Randomized record returned through WebMCP
- Existing user input preserved
- No submission or navigation during tool calls
- Manual navigation without WebMCP

## Kanboard

[Run](../releases/kanboard/run.json) · [Prompt](discovery-4201.txt) · [Usage](../releases/kanboard/usage.json) · [Evidence](../releases/kanboard/state.json) · [Patch](../releases/kanboard/conversion.patch)

- Signed-out session denied
- Only approved tools registered
- Project totals, assigned work, board, sidebar and task detail match fixture
- Search and three creation drafts preserve existing input
- Eight business tables unchanged after administrator tools
- Regular member reads assigned board and drafts a task
- Member denied global project, group, permissions and private board
- Eight business tables unchanged after member tools
- Manual navigation without WebMCP

## RetailCheck

[Run](../releases/retail-checkout-system-9f3ab916-4203/run.json) · [Prompt](discovery-4203.txt) · [Usage](../releases/retail-checkout-system-9f3ab916-4203/usage.json) · [Evidence](../releases/retail-checkout-system-9f3ab916-4203/state.json) · [Patch](../releases/retail-checkout-system-9f3ab916-4203/conversion.patch)

- Original and converted views match
- Only approved tools registered
- Off-screen tools declined
- Public records match the original application
- Randomized record returned through WebMCP
- Existing user input preserved
- No submission or navigation during tool calls
- Manual navigation without WebMCP
