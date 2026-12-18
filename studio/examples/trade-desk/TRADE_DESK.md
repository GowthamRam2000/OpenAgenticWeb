# Trade Desk conversion workspace

[Open locally](http://127.0.0.1:4510/) · [Desktop](workspace.png) · [Mobile](mobile.png) · [Verified patch](trade-desk.patch) · [Run record](verification.json)

This release supports one authorized source revision of the existing [synthetic portal](../../../benchmark/fixtures/portal). Its sign-in creates a local test session. Its request counter is in memory. No real account, order, supplier or external repository is connected. Keep both servers on loopback.

## Run

Use the [benchmark prerequisites](../../../benchmark/sol/README.md) including a frozen Python environment, pinned upstream checkout and Codex installation. Tested with Node 24.20, Python 3.14, Chrome 159 and macOS. From this directory run the following.

```sh
npm ci --ignore-scripts
npm run build
npm start
```

Run `npm test` from a second terminal in this directory with the workspace running. This starts a separate ephemeral seller, exercises native WebMCP using Chrome's experimental switches and DevTools Protocol, verifies the manual fallback and patch applicability, and checks desktop, keyboard, mobile and CopilotKit interactions. No model calls are required for the tests or initial startup. Chrome builds lacking the WebMCP test domain cannot perform this verification. The converted page works manually in ordinary browsers.

## Review a conversion

- Open a capability for source evidence. Open Checks to repeat the independent browser suite. The revised minimum test changes the terms response in the test browser only.
- Open Changes to inspect or download a unified diff. To check without changing the original, run `git -C ../../../benchmark/fixtures/portal apply --check ../../../studio/trade-desk.patch`. The application button opens the active revision. Its loopback port changes after restart or activation.
- Run conversion sends the approved synthetic source to Azure for a new Codex job. It requires an authenticated Azure CLI session with access to oaw-sol. Costs apply. Approval selects a verified candidate locally by revision and digest. Pending review is in memory. Losing the server loses pending review. Active selections persist under runs/current. No push, deployment or production authorization is implemented.
- The CopilotKit 1.93.0 provider manages a self-hosted AG-UI 1.0.5 HTTP agent. Quick actions use local evidence. Other questions send the current question and limited revision evidence to Azure. Keep sensitive data out. The server requests Entra credentials, sets store to false and has no tools for Copilot to write files or approve changes. The browser receives AG-UI run, state and message events. Conversation history is local to the current view. The backend answers each question independently.
- The original application logic remains in trade.js and server.mjs. The conversion also replaces the HTML shell and adds a confirmation step. It does not change the original source directory. A production pilot should offer an integration-only patch and preserve existing branding.

## Evidence and boundaries

The initial Codex job took 33.8 seconds, the second 22.1 seconds before independent checks. Both passed nine browser checks. An incorrect approval digest returned HTTP 409. The second candidate was discarded after validation. The in-app browser separately discovered both native tools, refused a signed-out read, read the signed-in minimum of 100 and prepared 250 without committing. Free-form Copilot answered a live Azure question.

[convert.py](convert.py) reuses the isolated benchmark harness. The prompt explicitly specifies the four expected operations. Codex generates the adapter and maps their source locations. The packaging step owns the manual UI, registration policy and activation. It routes the two approved operations through the unchanged upstream ActionRegistry with local-only scope. It includes the upstream license in the patch. This targeted extension does not regenerate the full WWAW network or claim MVP conformance. Different generated module shapes may fail packaging and require review.

Before production, add authenticated tenant boundaries, separate review roles, persistent audit and run recovery, isolated generated-code verification, authenticated seller APIs, server-side deduplication and reconciliation, and a managed browser compatibility policy. The current workspace trusts the local operator. A manual submission can still be repeated. Verification is scoped to this app and cannot establish safety for arbitrary code.

The npm lock pins the KaTeX override to 0.19.1. The audit still reports nine high-severity findings in the Zod dependency chain. Forcing Zod 4.6.7 across CopilotKit packages broke browser startup. Retain the tested lock for this local pilot and block production release until a compatible fix passes the suite. Keep user-supplied code and customer data out of the pilot.

## Interface verification

The [concept](concept.png) and [Chrome capture](workspace.png) were compared at 1488 × 1058. The navigation, title and actions, inventory columns, access status, conversion summary and Copilot layout match the design. Visible primary labels were preserved. The narrower centered canvas, row disclosure controls and lighter background are intentional. At 390 × 844, access labels move under the capability and Copilot stacks below the table. The in-app browser verified the workspace, the live answer and the buyer tool flow. Chrome automation added repeatable captures and experimental protocol checks.

Design references include [Railway](https://mobbin.com/screens/fca24d24-ab3c-4dec-a5d3-e90b18e90af1?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) for active versus pending releases and [Snowflake](https://mobbin.com/screens/70aee1ff-b027-4508-8ef3-dc22a4c73bfe?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) for deployment scope.
