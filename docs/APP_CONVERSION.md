# Turn existing enterprise web apps into agent-friendly applications

**Current product plan · 16 December 2026**  
[Walk through the simulated conversion](PILOT_ECONOMICS.html#convert) · [Measured baseline](../benchmark/sol/REPORT.md) · [Commercial thesis](ENTERPRISE_STRATEGY.md)

The product is an engineering workspace for an enterprise's existing web applications. Connect a repository, choose a task users need, and receive a tested pull request that adds an agent interface while preserving the existing UI, permissions and business logic. Rerun the relevant tests when the app changes. New sites from approved templates remain a secondary entry point. The distributor is our first demonstration. Recovery Desk is an independent client.

## What the operator does

1. **Select an application.** Start with an authorized Git repository and a staging environment. Pick a branch and identify the owner. For a third-party SaaS product use only its supported extension surface or documented API and an authorized companion. A public URL permits an assessment. Neither native desktop conversion nor universal black-box automation is in the first release.
2. **Discover work.** Ask Codex to follow a real user journey through routes, forms, components, state stores, validation, service calls, authorization and tests. Reproduce it with a test account in staging. Present candidates with file references, observed evidence, confidence and unknowns. Source code alone cannot establish production permissions.
3. **Choose capabilities.** Approve individual operations by audience and channel. For each, record the underlying handler, typed inputs, result, actor, allowed roles, effect, freshness, consent, deduplication, owner and expected evidence. Default to hidden. Keep login, privilege changes, payments and irreversible actions manual in the pilot.
4. **Generate a patch.** From the pinned commit, run an isolated Codex CLI job against Azure GPT-6.2 Sol. Use the unchanged upstream skill for supported site conversion. Add separate framework-specific integration patches for React state, WebMCP and an optional embedded CopilotKit experience. Prefer the app's existing commands. If only a server change can make an action safe, stop at a draft and file a separate backend task.
5. **Prove equivalence.** Compare manual and agent paths from the same fixture state, including denials, account switches, keyboard navigation, expiry, validation errors and interrupted writes. Compare seller records, visible state and emitted effects. Preserve the original UI when optional tooling is disabled. Independent checks and an authorized reviewer decide release.
6. **Ship and maintain.** Show a diff, preview, evidence, cost and rollback plan. Customer CI deploys the reviewed revision. Watch changes to handlers, contracts, permission rules and content. Run affected journeys and open a proposed repair when needed. Revoke stale tools promptly. Avoid regenerating the entire app.

## Distinct roles in the system

| Component | Job | Boundary |
|---|---|---|
| Codex harness + Azure GPT-6.2 Sol | Investigate source, generate code and tests, diagnose regressions and propose repairs | Bounded build jobs in a disposable checkout. No production credentials or direct release access |
| Upstream agentify-website | Produce the supported website network, action bindings and linking artifacts | Keep upstream pinned and unchanged. Evaluate supported paths independently |
| WebMCP | Expose explicitly approved page actions to supporting browser agents | Optional browser adapter. Verify discovery and invocation per client. Preserve ordinary HTML and forms |
| CopilotKit | Render the operator assistant, typed review cards and optional in-app assistant | One visible assistant per page. Reuse an existing assistant when present. Avoid adding a competing widget to every app |
| AG-UI | Stream workflow progress, tool status, review state and human decisions between the orchestrator and UI | A server adapter converts sanitized job events. Never expose raw shell output, tokens or private reasoning |
| Existing application | Authorize and execute each action, enforce validation and record the result | The application remains authoritative even if every AI component is disabled |

### Operator copilot and AG-UI integration

Use a self-hosted [CopilotKit runtime](https://docs.copilotkit.ai/teams/strands/backend/copilot-runtime) with the React and runtime v2 entry points. A dedicated backend orchestration service presents an AG-UI agent. Start with deterministic job state and a typed set of operations. An optional Azure conversational model may explain redacted evidence. Keep credentials behind the server. The browser never controls Codex directly.

- Map one tenant-scoped conversion to a thread and one execution attempt to a run. Send [AG-UI events](https://docs.ag-ui.com/concepts/events) for run and step lifecycle, initial STATE_SNAPSHOT and subsequent STATE_DELTA updates. Expose selection, status, evidence IDs, patch digest and required reviews. Reconnect using durable state and deduplicate repeated events.
- Use predefined React components for a capability checklist, permission comparison, manual versus agent replay, patch review and approval request. Frontend tools can navigate, filter and preview. A server action validates repository scope, cost and actor before starting a job.
- For decisions implement the documented [interrupt and resume](https://docs.ag-ui.com/concepts/interrupts) flow. A RUN_FINISHED interrupt pauses the workflow. Resume on a new run for the same thread with responses to open interrupts. Verify identity, current permissions, base commit, patch digest and expiry server-side. Reject stale or duplicate approvals. If the selected UI SDK lacks the needed behavior, use the same server review record with an explicit review form. Never treat a completed stream as permission to merge.
- Test reconnect during generation, two reviewers, a revised patch, canceled jobs and tenant separation. A failed connection must not repeat work. Record versions and distinguish preview from real execution.

**Dependency baseline.** Verified npm latest tags and package metadata on 16 December 2026. Pin [@copilotkit/react-core](https://www.npmjs.com/package/@copilotkit/react-core/v/1.93.0) and [@copilotkit/runtime](https://www.npmjs.com/package/@copilotkit/runtime/v/1.93.0) at 1.93.0. Both export /v2 and depend on @ag-ui/core and @ag-ui/client 1.0.5. Use [@ag-ui/core](https://www.npmjs.com/package/@ag-ui/core/v/1.0.5) and @ag-ui/client 1.0.5 where directly imported, plus @ag-ui/encoder 1.0.5 if writing the TypeScript stream. Check the [release notes](https://github.com/CopilotKit/CopilotKit/blob/main/CHANGELOG.md) before adding MCP Apps widgets. Those widgets are separate from WebMCP. Recheck versions when implementation starts and commit the app package lock separately from benchmarking. No new runtime dependencies are needed by this offline concept.

## Delivery and business gates

| Proposed sprint | Demonstration | Stop or advance |
|---|---|---|
| 1 · Existing React application | Discover an existing cart, read its current state and prepare an editable quantity change. Produce a reviewable patch, with the operator UI showing actual job events | Original UI tests pass. Agent and manual changes agree. Invalid quantity and unauthenticated access behave as expected |
| 2 · Multiple interfaces | Add WebMCP public read and CopilotKit review with AG-UI pause, reconnect and resume | A real browser client calls the tool. Unsupported clients retain manual access. Stale review cannot merge |
| 3 · Authenticated workflow | Convert the distributor quote draft, exercise changed terms and lost acknowledgments | Only enable submission after the backend proves deduplication and lookup. No private fields in public tools |
| 4 · Transfer and maintenance | Convert a second team's service portal. Read case status and prepare an update. Rename a handler and change a role | Measure integration effort, incorrect recommendations, breakage caught and restoration time. Check for distributor-specific code |

**Who pays and why.** A platform engineering leader pays if the second app ships faster with less review and maintenance than a team using Codex and the upstream skill alone. A workflow owner co-sponsors if customers complete work with fewer errors or interventions. Start with a fixed-scope conversion and test annual pricing for maintained workflows across applications. The [quote economics](PILOT_ECONOMICS.html#economics) illustrate only the commerce case. Do not add engineering savings twice.

**The moat to earn.** Build reusable knowledge about which application patterns map safely to which actions, plus independent tests and evidence from subsequent changes. Keep raw mappings tenant-owned. Measure whether reusable adapters and synthetic regression cases reduce effort on an unfamiliar app. If every deployment requires bespoke engineering, price it as a service.

**Four ambitions.** Speed means a tenfold reduction in active effort at equal quality. Altitude means taking responsibility for completion of a business process across apps. Depth means tracing every action to the correct role, source and committed effect. Range means combining software analysis, browser interoperability, human factors, operational economics and independent evaluation. These are hypotheses. The existing benchmark demonstrates first conversions on synthetic sites. It does not establish enterprise readiness.
