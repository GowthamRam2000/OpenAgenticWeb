# Drift Guard

A GitHub App webhook receiver that reruns the release checks a pull request can break, and reports the result as a check run. It never repairs on its own: a failing check names the broken tools and points to a repair that needs owner approval.

## What it does

1. Receives `pull_request` events (`opened`, `synchronize`, `reopened`). Other events get `204`; `ping` gets `200`.
2. Verifies `X-Hub-Signature-256` (HMAC-SHA256 of the raw body) against `OAW_GUARD_WEBHOOK_SECRET`. A missing or wrong signature gets `401`, and nothing else runs. Bodies over 5 MB get `413`.
3. Maps the repository to a release (`projects/*.json` `repository`, or `OAW_GUARD_REPOS`), lists the pull request's changed files and maps them to affected jobs (`jobs.mjs`):
   - a tool's own source file affects that tool;
   - the converted asset (the file the release patch changes) affects every tool;
   - other markup and styling in scope (`uiScope`) affects every tool on the release;
   - anything else affects nothing, and the check passes without running.
4. Opens an in-progress check run, then runs the affected checks. The guard fetches the pull request head and takes the PR's diff to the affected files. Where the run happens:
   - **Sandbox (default).** If the intake sandbox is ready for the app, the guard exports the pinned revision, applies the diff with `git apply` (no PR code runs on the host), and `guard/sandbox_check.py` installs, starts and checks that version through `conversion/sandbox/runner.py`: install with registry-only network, launch with no network, then the saved recipe checks (`conversion/sandbox/checks.mjs`).
   - **No sandbox.** The check completes `neutral` with reason `sandbox-required` and says why in plain words (Docker not running, the app's language not supported yet, or no saved setup steps). Nothing runs.
   - **Host run.** With `OAW_GUARD_HOST_RUN=1`, the previous host runner applies the diff onto the pinned release and runs `server/drift.mjs --replay` (the release acceptance check plus a plain end-to-end test) in a child process on the guard host.

   "Ready" means `sandbox_check.py ready` answers: Docker responds to `docker info`, and the release has a `recipe.json` whose runtime is `node` or `python`. Kanboard (PHP, no recipe) is never ready, so its pull requests need a host run.
5. Completes the check run:
   - `success` when no job is affected or all affected jobs pass;
   - `failure` with the broken tools, the failing job and a proposed repair stub (`repair needs approval`);
   - `neutral` when the change does not apply to the pinned release, the pull request comes from a fork, no sandbox is ready (`sandbox-required`), some affected tools have no sandbox test, or the guard or the sandbox itself failed.

The webhook is acknowledged with `202` before the check runs, so GitHub's 10-second delivery timeout is not at risk. Redelivered events with the same `X-GitHub-Delivery` are ignored.

## Policy

`OAW_GUARD_AUTO_DISABLE=1` turns on the auto-disable policy (off by default). When a check fails, the result names the tools to turn off until a repair verifies, and the check-run summary says so. Repairs are never run by the guard, so no repair is ever verified here. This flag records intent in the result; turning the tool off in the release is left to the owner's governance flow.

## Environment

| Variable | Purpose |
| --- | --- |
| `OAW_GUARD_WEBHOOK_SECRET` | Webhook secret. Required. Never logged. |
| `OAW_GUARD_APP_ID` | GitHub App ID. |
| `OAW_GUARD_PRIVATE_KEY` or `OAW_GUARD_PRIVATE_KEY_PATH` | App private key (PEM content, or a path read once at start). Keep it in a secret store. |
| `OAW_GUARD_PORT`, `OAW_GUARD_HOST` | Listen address. Defaults `5310`, `127.0.0.1`; put a TLS proxy in front. |
| `OAW_GUARD_REPOS` | Optional JSON map from an installed repository (`owner/name`) to a release repository, for forks of upstream. |
| `OAW_GUARD_ALLOW_FORKS` | `1` to check pull requests from forks. Off by default; see Security. |
| `OAW_GUARD_AUTO_DISABLE` | `1` to turn on the auto-disable policy. |
| `OAW_GUARD_HOST_RUN` | `1` to run pull request code on the guard host when no sandbox is used. Off by default. |

Run from `studio/`: `node guard/server.mjs`.

## App registration (owner steps)

These steps are not automated, and nothing in this repository registers an App or posts to GitHub.

1. GitHub → Settings → Developer settings → GitHub Apps → New GitHub App.
2. Webhook URL: the public HTTPS address of the guard. Webhook secret: a long random value, stored as `OAW_GUARD_WEBHOOK_SECRET`.
3. Repository permissions:
   - Checks: **Read and write**
   - Pull requests: **Read-only**
   - Contents: **Read-only**
   - Metadata: Read-only (required by GitHub)
4. Subscribe to events: **Pull request**.
5. Where can this App be installed: Only on this account, until a pilot needs otherwise.
6. Create the App, note the App ID, and generate a private key. Store the key in a secret store, not in the repository.
7. Install the App on the repositories that carry a release, and map any fork with `OAW_GUARD_REPOS`.

## Security

- Pull request code runs only inside the intake sandbox by default (see `conversion/sandbox/runner.py` for its isolation and limits). The sandbox child gets `PATH`, `HOME`, `LANG`, `TMPDIR` and Docker settings only, never the webhook secret or App key. `OAW_GUARD_HOST_RUN=1` brings back host runs: for PHP and Python templates that executes pull request code on the guard host, so then run the guard itself in a network-restricted sandbox. Fork pull requests are not checked unless `OAW_GUARD_ALLOW_FORKS=1`.
- Inputs from the payload are validated before use: commit IDs, the base branch name, the clone URL (`https://github.com/owner/name.git`) and repository path segments.
- The GitHub client and runners are injectable (`createGuard({ client, runner, hostRun, hostRunner, sandboxReady, sandboxRunner })`); an explicit `runner` is always used as given. Tests use a fake client, fake runners, a fake sandbox command, an injected readiness probe and fixture payloads (`fixtures/`).

## Tests

`node --test tests/guard.test.mjs` (from `studio/`). No network, no Docker, no Chrome, no GitHub calls. The real sandbox path (Docker install, launch and checks) is not exercised by these tests.
