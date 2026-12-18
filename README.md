# OpenAgenticWeb

**Which workflows in our applications can an AI agent safely help with, and how do we prove it before a pilot?**

OpenAgenticWeb converts an existing web application into an agent-ready release and gives a reviewer the evidence to decide. **Studio** inspects a pinned checkout, generates a reviewable WebMCP patch, runs browser checks against the original application and shows what changed. The **Flagship** site publishes that evidence and lets four independent peers verify a release before anyone approves it.

Agents only ever read or draft. People keep every submit, delete and permission change.

![Studio overview: a seating chart of 28 workflows across three applications](studio/reports/ui/overview-dark.png)

[Design system](DESIGN.md) · [Architecture](docs/ARCHITECTURE_STATE_MAP.md) · [Studio guide](studio/README.md) · [Flagship guide](studio/challenge/README.md) · [Executive deck](docs/EXECUTIVE_DECK.html) · [Compliance matrix](docs/COMPLIANCE_MATRIX.md) · [Rights](docs/ATTRIBUTION_AND_RIGHTS.md) · [HTTPS deploy kit](deploy/README.md) · [WebMCP bridge (MIT)](packages/wwaw-webmcp-bridge/README.md)

## Contents

- [How the interface tells the story](#how-the-interface-tells-the-story)
- [What the releases demonstrate](#what-the-releases-demonstrate)
- [New capabilities](#new-capabilities)
- [Quick start](#quick-start)
- [Tests](#tests)
- [Generated artwork (C++20)](#generated-artwork-c20)
- [Repository map](#repository-map)
- [License](#license)

## How the interface tells the story

Every screen is built like a short scene, borrowing from Keith Johnstone's *Impro*. The words are plain enough for someone who has never heard of an AI agent:

1. **The question.** A small eyebrow names what the screen answers, e.g. *Which jobs in your apps can AI help with?*
2. **The answer.** One plain sentence, e.g. *AI can help with 23 of 28 jobs. 5 stay with people.*
3. **Three beats.**
   - **Strength** is the platform: the routine that stayed true.
   - **Change** is the tilt: the one thing that moved.
   - **Next step** is the resolution: the decision left to you.

You always hold the high status. The AI offers, and people approve.

Pages and buttons are named with nouns; each page answers one question:

| Page | Question it answers |
| --- | --- |
| Summary | Which jobs in your apps can AI help with? |
| Second opinions | Can someone else double-check the work? |
| Page changes | What happens when an app's page changes? |
| Safety tests | Can a sneaky web page trick the AI? |
| AI connections | How do I plug in my own AI tools? |
| Decision (per app) | Can this app join the AI pilot? |
| AI permissions | What may the AI do in this app? |
| Tests | Does the new version work like the original? |
| Trial runs | Did the AI actually get the jobs done? |
| AI search score | Can AI find and understand this app? |
| Code changes | What did we change in the code? |

The **seating chart** shows every app at a glance:
- Each dot is one job.
- Each wedge is one app.
- The rings show how much the AI may do: closer in means more AI help.

| Mark | Meaning | Colour |
| --- | --- | --- |
| Filled dot, inner ring | **Reading**: answers from what is already on screen | Green |
| Filled dot, middle ring | **Form filling**: a person checks it and presses submit | Amber |
| Hollow dashed dot, outer ring | **People only**: no AI involvement | Grey |

Green and amber mean the same thing on every chip, bar and number in the product. See [DESIGN.md](DESIGN.md) for the palette, control scale and story rules.

| Release review | Flagship evidence |
| --- | --- |
| ![Release screen](studio/reports/ui/kanboard-release-dark.png) | ![Flagship site](studio/reports/ui/flagship-dark.png) |
| **Page changes** | **Second opinions** |
| ![Drift recovery](studio/reports/ui/drift-dark.png) | ![Federation](studio/reports/ui/federation-dark.png) |

Short motion clips of the Studio, the Flagship run and the review assistant are in [studio/reports/clips](studio/reports/clips).

## What the releases demonstrate

| Measure | Verified result |
| --- | --- |
| Enabled workflows | 23/28 across three apps. The 7/19 baseline covers two apps only. |
| [Kanboard](studio/releases/kanboard/state.json) (PHP) | 4/12 → 11/12 |
| [Datasette](studio/releases/datasette-f6311732-3001/state.json) (Python) | 3/7 → 6/7 |
| [RetailCheck](studio/releases/retail-checkout-system-9f3ab916-4203/state.json) (Node.js) | 6/9 with no baseline |
| Real Azure trials | 23/23 test tasks verified at $0.0024 per verified task |
| Fleet payload | 91.0% fewer bytes comparing raw HTML with WebMCP catalogs plus responses. Kanboard ratio 13.4×. |
| Combined scenario steps | 23 → 15 from manual to agent execution |
| Cumulative Azure ledger | $1.342158 ($1.34 rounded) across runs, including work outside these trials |
| Local flagship | AgentsReady 100/100 · §6 tests 7/7 · Stage 1 conformance [scripted PASS](studio/reports/final-conformance-scripted.txt) and [live PASS](studio/reports/final-conformance-live.txt) |

The checks use test records. Workflow coverage counts reads and drafts. Trial success counts only attempted tasks. Production savings are unmeasured. The live conformance result used a governed router on loopback. **S2 remains open** until the site is published over public HTTPS and revalidated.

Five open protocols connect the review process:
- **MCP** exposes tools.
- **A2A** publishes agent skills.
- **WebMCP** runs browser actions.
- **WWAW** coordinates sites.
- **AG-UI** streams review events.

[OpenAPI 3.1 and GitHub Actions](studio/reports/sprint11.md) support integration and repeatable verification.

| Test | Observed result |
| --- | --- |
| [Drift recovery](studio/reports/drift-repair.json) | RetailCheck lost one read after a selector changed. Codex restored it in 15.99 s for $0.08 rounded. The disposable patch stayed inactive. |
| [Safety containment](studio/reports/safety-eval.json) | 6/6 checks passed, including three live Azure decisions. Drafts, permissions and peer boundaries held. |
| [Readiness scans](studio/reports/geo-uplift.json) | Datasette 34 → 93 and RetailCheck 40 → 97 on local public fixtures. Kanboard stayed protected. These scores measure discoverability, not search ranking. |
| [Federation](studio/reports/federation-bench.json) | 4 independent cross-origin peers returned six verified receipts in 73.6 ms in parallel versus 147.3 ms sequentially, one local run per mode. |
| [Live conformance check](studio/reports/final-conformance-live.txt) | PASS P2 page.model with HTTP 200, PASS P4 page.asks on charter refusal and PASS P5 page.partner on refused contact. |

## New capabilities

Built for [the 10x plan](docs/PLAN_10X.md); see its Build status for measured results.

- **AI job server lane.** Each Studio port serves the release's approved read and draft jobs over MCP (`/lane/mcp`) and OpenAPI (`/lane/jobs/<job>`) in a headless page that carries the caller's own app session. A job opens only the screens the release recorded it on. Call logs are hash-chained and readable only by a signed-in session.
- **Signed evidence.** Peers sign their receipts with Ed25519 and publish keys at `/.well-known/oaw-keys.json`; the hub signs pilot approvals. **Run replay** on the Flagship verifies the peer receipt chain in the browser and says "signed answers" only when every signature checks. `GET /api/assurance` and `/api/assurance.zip` check and export the evidence pack; `node tools/verify-assurance.mjs` rechecks it offline.
- **Per-job spending limits.** `/api/onboard/start` opens a budget job for an unseen public GitHub repo and runs `conversion/intake.py` in a sealed container, reporting progress at `/api/onboard/status/<id>`. It still needs admin approval, live inference switched on and a spending limit; defaults stay at an $8 cap under a $10 seal with live inference off.
- **Upstream change replay and guard.** `/api/drift/history` reports replayed upstream commits; `studio/guard` checks pull requests in the intake sandbox and refuses (`neutral`, `sandbox-required`) when no sandbox is available.
- **Intake funnel.** `/api/intake/funnel` reports the 20-repo unseen set.

## Quick start

### Requirements

- Node.js 24.20+ and npm.
- Git, Google Chrome and a POSIX shell.
- For conversions and the Python CLI: Python 3.14+ with [uv](https://docs.astral.sh/uv/), and PHP 8.4 with SQLite, mbstring and GD.
- For rebuilding the artwork: a C++20 compiler (clang++).

The flagship and the Docker images load the pinned agentic-web reference runtime (commit `329ed5c840fdba845880401ff4c1fe3394a7a8c9`). Set `OAW_REFERENCE_REPO` to that repository's Git URL. For Docker builds, pass it as `--build-arg REFERENCE_REPO=...`.

### Studio

Studio serves one review workspace per application:
- Datasette on port 4512.
- Kanboard on port 4513.
- RetailCheck on port 4519.

```bash
cd studio && npm ci && npm run build && npm start
```

Open <http://127.0.0.1:4512/>. Press <kbd>⌘K</kbd> to jump between screens, and use **Ask** to open the review assistant.

> **New conversion** and live inference send source context to Azure and **incur charges**. Everything else runs locally on test data.

The disposable Kanboard preview uses its upstream initial admin account, `admin` / `admin`. Use local test data only.

See the [Studio guide](studio/README.md) to onboard your own application.

### Flagship and peers

Start in the repository root with ports 4514–4518 free. These commands use saved evidence and a scripted router, with inference off.

```bash
test -d benchmark/upstream || (git clone "$OAW_REFERENCE_REPO" benchmark/upstream && git -C benchmark/upstream checkout 329ed5c840fdba845880401ff4c1fe3394a7a8c9)
cd studio && npm ci && mkdir -p runs && npm run build
(
  peers=""
  trap 'kill $peers 2>/dev/null || true' EXIT
  for name in governance_verifier kanboard_peer datasette_peer retailcheck_peer; do
    site=$(PEER_NAME="$name" node challenge/peer-build.mjs) || exit 1
    node challenge/peer-server.mjs "$site" &
    peers="$peers $!"
  done
  node challenge/server.mjs "$(node challenge/build.mjs)"
)
```

Open <http://127.0.0.1:4514/>. Select **Ready for pilot**, then **Run replay** for the independent checkers, **Trick test** for the safety check, and **Pilot approval** for the decision.

## Tests

Run these from `studio`.

| Command | What it covers |
| --- | --- |
| `node --test tests/*.test.mjs` | Unit, evidence, guardrail, protocol, federation, interop, job lane, signing, budget and guard suites (175 tests together with the bridge suite). Stop local servers first, because the interop suite needs ports 4514–4515. |
| `npm run test:laptop` | Real-browser layout checks at 1280, 1366, 1440, 1512, 1920, 2560 and 3840 px in light and dark: axe accessibility, clipping, overflow and alignment. Needs the four peers on 4515–4518. Regenerates `reports/ui/*.png` and `reports/layout-metrics.json`. |
| `node tests/record-clips.mjs` | Re-records the motion clips (needs ffmpeg). |
| `node --test ../packages/wwaw-webmcp-bridge/tests/bridge.test.mjs` | The MIT WebMCP bridge. |
| `npm test` | Job lane, signing, assurance, job budgets, intake start, guard and setup-kit suites, the Python intake and pacing tests, then the per-app browser walkthroughs. |
| `npm run test:python` | Python intake, sandbox, pacing and budget tests only. |

## Generated artwork (C++20)

The seating chart, the story-beat icons, the duotone icon suite and the SHA-256 proof seals are drawn by a small dependency-free C++20 program, [tools/oaw-art/oaw_art.cpp](tools/oaw-art/oaw_art.cpp). It reads the sealed release data and writes deterministic SVG geometry into `studio/src/generated/`. It also inlines the same drawing into the static Flagship page.

```bash
cd studio && npm run build:art
```

The program compiles with `-Wall -Wextra -Werror`. `tests/cpp-art.test.mjs` checks that its output is deterministic and matches the committed files.

## Repository map

| Location | Purpose |
| --- | --- |
| [studio/src](studio/src) · [studio/server](studio/server) | Studio UI (React 19 and Vite) and local server: review, role checks, spend controls and trials |
| [studio/conversion](studio/conversion) · [studio/projects](studio/projects) | Source discovery, patching and acceptance profiles |
| [studio/releases](studio/releases) · [releases-baseline](studio/releases-baseline) · [reports](studio/reports) | Digest-bound release evidence, screenshots, clips and saved checks |
| [studio/challenge](studio/challenge) | Flagship hub, four peers and their browser checks |
| [packages/wwaw-webmcp-bridge](packages/wwaw-webmcp-bridge) | Reusable site-action adapter and manifest generator (MIT) |
| [tools/oaw-art](tools/oaw-art) | C++20 artwork generator |
| [src/openagenticweb](src/openagenticweb) · [benchmark](benchmark/sol/README.md) | Python CLI for local orchestration and evaluation |
| [deploy](deploy/README.md) | Dockerfiles and HTTPS deploy kit |
| [docs](docs) | Architecture, conversion method, strategy and submission material |

## License

Original code is released under the [MIT License](LICENSE). The bundled sample applications and the reference runtime keep their own licenses. See [ATTRIBUTION_AND_RIGHTS.md](docs/ATTRIBUTION_AND_RIGHTS.md), and review third-party terms before redistributing.
