# OpenAgenticWeb Studio

[Datasette](http://127.0.0.1:4512/) · [Kanboard](http://127.0.0.1:4513/) · [Release screen](reports/datasette-release.png)

## From application to verified release

1. Select an application in the header. **Open preview** starts a browser session against the active preview. Use a WebMCP client for agent tasks. The review assistant in Studio answers questions about the release.
2. Inspect **Workflows**. Expand a row and choose **View source** to inspect the original code. Only **Open on GitHub** leaves Studio for source review.
3. Use **New conversion** to request a new Azure analysis of the pinned checkout. This incurs charges. In **Changes**, inspect the patch, test it, then activate or discard. Activation switches the local preview. The original Git checkout stays unchanged.
4. Under **Release**, choose **Download source ZIP** for the complete patched source archive. Use **Release files** for the patch and report. Export before restarting or moving a workspace. Prebuilt releases live under `studio/releases`. Reruns use `studio/runs/<id>` and a local active pointer. Preview sessions use disposable databases under `studio/runs/session-*`. Do not use live data.

## Datasette 0.65.7

[Upstream Python source](https://github.com/simonw/datasette/tree/f631173233e81f74fd8cce9136765fb24bf7fa4b) · [Bundle](releases/datasette-f6311732-3001/converted.zip) · [Inventory](releases/datasette-f6311732-3001/manifest.json) · [Launch recipe](releases/datasette-f6311732-3001/recipe.json) · [Checks](releases/datasette-f6311732-3001/state.json)

Open the maintenance orders table. Ask a connected agent to list visible orders, read the result count, or prepare a filter value of Scheduled. The person chooses a column and applies the filter. Record details, navigation and export remain manual. The generated integration loads on table pages. WebMCP requires a supporting browser and agent. AG-UI and CopilotKit power the Studio assistant separately.

The [worker](conversion/discover.py) generated the recipe, sample records, source references, JavaScript and expected values. The [runner](conversion/recipe.py) installs a Python package via uv, creates a SQLite fixture and locks dependencies. [Browser checks](server/recipe-checks.mjs) compare against a pristine launch, use a new random record marker, check visible output and protect existing input. The text comparison normalizes millisecond durations. Generated expectations share the discovery model's assumptions. Add independent business acceptance cases before deployment.

The denominator for coverage is the discovered sample. Conversion seconds include provider backoff and exclude separate verification. Total tokens include cached input. See [run.json](releases/datasette-f6311732-3001/run.json) and [usage.json](releases/datasette-f6311732-3001/usage.json). No production task success, savings, traffic, revenue or invoice amounts are collected.

## Adding a trusted Python application

Install uv and the prerequisites below. Clone a reviewed public HTTPS GitHub repository inside `studio/sources`. From `studio`, run `../.venv/bin/python conversion/onboard.py sources/NAME`, then restart Studio. The command sends source context to Azure and executes package and application code locally. Use an isolated environment for trusted repositories. The browser cannot import arbitrary URLs. This runner targets public Python applications with an installable CLI, SQLite fixtures and tracked JavaScript. Catalog ports start at 4512 in sorted profile order. For an existing discovery, passing its numeric job ID reuses its artifacts.

To try the standalone Datasette bundle, extract it and follow README.txt. Use a clean folder with Python 3.12 and uv. The archive includes synthetic fixture definitions and excludes session databases.

## Kanboard

[Workspace](http://127.0.0.1:4513/) · [Desktop](reports/kanboard.png) · [Mobile](reports/kanboard-mobile.png) · [Git patch](releases/kanboard/conversion.patch) · [Generated inventory](releases/kanboard/manifest.json) · [Acceptance record](releases/kanboard/state.json)

## What ran

On 16 December 2026, Codex CLI 0.178.0 with Azure GPT-6.2 Sol analyzed a clean archive of [Kanboard 1.2.59](https://github.com/kanboard/kanboard/tree/e518e43787de3a9f82b9341f35660dc12b86b22f), a PHP and SQLite project management application. The upstream checkout is unchanged. The [discovery prompt](conversion/discover.py) supplies the output contract and permission limits. It contains no target name, route, selector, business workflow, tool name, expected count or test answer. It requests representative workflows, so the inventory is partial. The worker had no runtime accounts, test records or site-specific test suite in its input archive.

The worker chose the JavaScript entry point, produced source references for 12 workflows and wrote [four browser tools](releases/kanboard/tools.js). Three read visible project totals, task groups or board titles. One prepares a search and protects existing text. Eight navigation and form workflows remain manual. The signed-in guard checks the rendered page. It does not revalidate server sessions or prove role isolation after permissions change. Access descriptions are source-based inferences. Test coverage is signed out and one local administrator, without a separate limited-role account.

The [packager](server/project.mjs) validates source paths and line availability, bundles the generated module with the upstream ActionRegistry and emits a standalone patch with a license. No generated tool implementation was hand-edited. This uses the registry portion of the upstream skill. It does not generate a full cross-site network or claim challenge conformance. The patch targets a compiled JS asset. An upstream asset rebuild requires reintegration.

The [run](releases/kanboard/run.json) took 275.7 seconds, including 172 seconds of [Azure backoff](releases/kanboard/usage.json). This is one conversion. The clock excludes installing PHP and the separate application and UI suites. It establishes neither a human speedup nor commercial impact.

## Reproduce

From the repository root, follow [benchmark prerequisites](../benchmark/sol/README.md) for the Python environment, pinned upstream checkout and npm installation under benchmark/sol. Also use PHP 8.4 with SQLite, mbstring and GD. Supply OAW_PHP if PHP is outside PATH and the Homebrew location. The startup script uses a private loopback process. Chrome 159 with the experimental WebMCP test domain is needed for native tests.

From studio, skip the clone if already present.

```sh
git clone --depth 1 --branch 0.65.7 https://github.com/simonw/datasette.git sources/datasette
git clone --depth 1 --branch v1.2.59 https://github.com/kanboard/kanboard.git sources/kanboard
npm ci --ignore-scripts
npm run build
npm start
```

Choose **Open preview**. The disposable Kanboard instance uses its upstream initial admin account with username and password both `admin`. Use only local test data. Each server start or activation creates a separate SQLite instance with an Operations project and two tasks. Browser agents on compatible clients can inspect the dashboard and draft a search. A Kanboard page on an unsupported browser retains its manual UI.

In a second terminal from studio, run the following without model calls.

```sh
npm run verify
npm test
git -C sources/kanboard apply --check ../../releases/kanboard/conversion.patch
```

Verification applies the patch to a fresh Git archive and invokes the generated tools through Chrome's native WebMCP domain with randomized project and task names. The site-specific fixture and expected outcomes live separately in [projects](projects/acceptance.mjs). The tests also inspect the ordinary page without WebMCP. A separate browser session verified actual signed-out refusal, two open tasks in Backlog and the two matching task titles.

**New conversion** reruns paid Codex discovery. Inspect the proposed patch before testing it. The active application is separate from the candidate. Approvals bind to the revision and digest. A release starts a fresh local instance. No live deployment or external pull request is created. Quick questions use verification evidence via CopilotKit and AG-UI. Free-form questions send the question and workflow metadata to the configured Azure deployment. No server-side write tools are exposed to chat.

## PHP profile limits

To discover a different authorized public repository, run `../.venv/bin/python conversion/discover.py /path/to/checkout NUMERIC_JOB_ID` using a fresh numeric ID from studio. This sends source context to Azure. Only tracked HEAD files enter the source snapshot. Review the resulting runs directory before executing code. The profile selected through OAW_PROJECT supplies repository location, commit, launch settings, local sign-in selectors and a separate acceptance module. The Kanboard launcher supports PHP and a tracked JavaScript asset. The separate Python recipe runner is documented above. No arbitrary repository URL is executed by the web UI.

This is a loopback engineering pilot. Generated JavaScript and the application run on the local machine. Use trusted repositories only. Before deployment add sandboxing, operator authentication, persistent customer storage, role-specific testing, isolated build workers and review gates. Nine high-severity npm findings remain in the Zod dependency chain from the previous release. The attempted major-version override broke CopilotKit. Maintain the tested lock pending a compatible upstream fix. Raw traces, local databases, sources and scratch directories stay outside the release bundle.

## UI review

The earlier interface spent a full column on chat, repeated the current app, presented a technical identifier under every label and showed connectivity without an actionable status. The new table shows the actual workflows, access mode and verification. The application link identifies the release once. Filters, search and disclosure preserve context. The assistant opens on request and Escape returns focus to its trigger. Mobile moves audience and verification into the expanded row.

[Meta's accessibility engineering article](https://engineering.fb.com/2020/07/30/web/facebook-com-accessibility/) informed focus management and keyboard review. The Mobbin search surfaced [Reddit Ads](https://mobbin.com/screens/5a0bbb4a-ab86-4df2-a1bd-8456e4919d46?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) and [Google Ads](https://mobbin.com/screens/c628c4db-eb11-468b-9dca-4565c8fc9817?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) for table controls. Neither was treated as a Meta screen.

The [test suite](tests/test.mjs) covers 320, 390, 720, 900 and 1440 pixel widths, disclosure, filter counts, empty search recovery, focus return, cancellation, assistant delivery and patch applicability. [Datasette](reports/datasette-accessibility.json) and [Kanboard](reports/kanboard-accessibility.json) axe reports cover eleven rendered states per application. Automated scans cannot establish full accessibility or usability.

## Outcomes and discoverability

**Outcomes** separates Azure agent trials from browser reports. A trial starts a fresh synthetic application, signs into the test account if required, and opens a previously verified screen for each task. The model selects a registered WebMCP tool and interprets its output. The driver checks returned values against fixtures and checks draft fields in Chrome. Task time includes both model turns and the web tool call but excludes launch, login and screen setup. These checks match selected evidence. They cannot establish that every statement in an answer is correct.

**Preview activity** shows tool execution, declines and errors. The browser emits a local `oaw:interaction` event. The private preview host opts in with a port-specific cookie and accepts only same-origin reports. Standalone ZIPs require a host collector for persistence. The ledger at `runs/outcomes.sqlite` stores release hashes, timing, workflow, trial and outcome metadata. The date selector filters reporting, without deleting older data. Treat preview reports as client-provided observations. They cannot establish completed business transactions.

**Discoverability** reports anonymous HTML and rendered entry-page checks from verification. Search advice follows [Google's guidance for AI features](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) and [indexing directives](https://developers.google.com/search/docs/crawling-indexing/block-indexing). No indexing service is contacted.

Run `npm run test:measurement` to test event delivery with an in-memory ledger. Run `python3 tests/archive.py` for a [source review archive](reports/studio-source.zip). It omits installed dependencies, vendor checkouts, private runtime sessions and billing credentials. The [Datasette trial](releases/datasette-f6311732-3001/trial-report.json) and [Kanboard trial](releases/kanboard/trial-report.json) are timestamped observations on synthetic fixtures.

Under **Verification**, record handoffs use a separate browser page to follow an unambiguous visible link and compare detail content with randomized fixture evidence. A browser handoff does not make navigation an agent capability. These measurements exclude inference. **Discoverability → Download review brief** creates a release-specific Markdown brief with evidence, recommended changes, manual tasks, source locations and a retest plan. [AgentsReady’s standard](https://agentsready.dev/standard) inspired separating common checks from task checks. Studio reports its own evidence and does not reproduce that score.

## Desktop review and evidence tests

[Product design brief](../docs/PRODUCT_DESIGN.md) · [Kanboard at 2×](reports/kanboard-1440.png) · [Datasette at 2×](reports/datasette-1440.png)

Use `npm run test:laptop` with Studio running and `npm run test:evidence` for the independent record and handoff counterexamples. The Verification and Changes screens compare the latest successful check with the prior snapshot. Proposed releases are compared against the active preview. A comparison checks workflow permissions, proof presence, browser checks, record matches and search signals. It does not establish that two source patches behave identically.

The recorded Azure trials predate the stricter answer validation. Future read trials require structured JSON that matches the tool response and checks against the fixture. Draft trials require one changed field and exact text. Previous answers were deliberately not retained, so earlier results cannot be rescored. The new checks were exercised with isolated browser sessions and counterexamples, without a fresh Azure trial.
