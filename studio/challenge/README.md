# Website evidence

An operations lead needs a decision before approving an agent pilot. Which workflows have evidence, and which must stay with people? Pilot review compares app-specific conversion patches with synthetic task results. It lists tested reads, separates drafts and manual work, and exports a shortlist tied to each patch. A changed patch without corresponding evidence stops the build. This checks consistency, not authenticity. Review labels and release titles before sharing. Use only synthetic releases.

## Reproduction

From studio with the upstream repository in ../benchmark/upstream and Chrome installed, run the following in separate terminals.

```sh
node --test tests/pilot.test.mjs tests/wwaw-interop.test.mjs
peer=$(node challenge/peer-build.mjs) && node challenge/peer-server.mjs "$peer" &
site=$(node challenge/build.mjs) && node challenge/server.mjs "$site"
```

```sh
node tests/pilot.mjs
node tests/pilot-router.mjs
node ../benchmark/upstream/conformance/check_site.mjs http://127.0.0.1:4514/ --local-site --scripted-only
```

Open Website evidence, choose Candidates, inspect each denominator, then Export shortlist. This path needs no key. Evidence search uses the organization’s selected deployment. If unavailable, the page labels local keyword matches explicitly. No automated action changes a source app. The reference runtime is copied unchanged with its Apache license. Only the generated site directory is intended for site testing. Never publish Studio, the review archive, collector or source folders.

The interop suite starts its own servers on ports 4514 and 4515. Run it with both ports free. Set `PILOT_PORT` and `PEER_ORIGIN` consistently for both builds and servers to change origins. The peer listens on loopback. Open Network permissions to inspect the live tool graph. Approve and verify authorizes one audit. Only the optional review ID can cross through private context. With inference off the browser follows a deterministic tool sequence. The peer recomputes patch digests against local evidence on each read. Both origins share the same release collection.

## Admin settings

The upstream specification, section 4 allows a publisher-funded router. The browser loads the unchanged engine and seven read actions. It never needs a personal key. The local gateway serves the generated files and restricts inference to an administrator-selected Azure deployment. The named model in the network is a routing alias.

Sign in as `admin` at http://127.0.0.1:4514/admin or the Studio worker's `/admin`. Both read the owner-only password in `studio/runs/.admin` and persist settings in `studio/runs/admin-settings.json`. Overriding `OAW_ADMIN_SETTINGS` places the password beside that file. Use a separate directory for disposable tests. The pilot admin browser check selects local results.

Live inference defaults to off. Enabling it allows Studio, trials and the pilot to send questions and tool results to Azure. The pilot uses `PILOT_AZURE_KEY` or Azure CLI credentials when `PILOT_AZURE_AUTH=entra` or when only `PILOT_AZURE_RESOURCE` is supplied. The pilot also limits each process to 24 attempts.

The benchmark relay has a fixed deployment and shares the dollar cap independently of the Studio toggle. The ledger in `studio/runs/budget.sqlite` accumulates across restarts. The default cap is $8 and the hard maximum is $10. An explicit `OAW_BUDGET_CAP_USD` further limits saved settings. Use the same paths and environment across processes. The rates in `server/rates.json` are assumed worst-case ceilings in cents per million tokens, ordered by uncached input, cached input and output. Verify them against your Azure agreement before enabling inference. The ledger estimates token costs and cannot guarantee the provider invoice, particularly for aborted calls or unreported usage.

This server is for loopback use only. Production requires HTTPS, authenticated business sessions, enterprise identity and authorization, durable configuration, provider quotas and an externally reachable manifest and router. The scripted checker intercepts inference and cannot certify those requirements.

## Entry readiness

Official rules and conformance guide. The submission deadline is January 11, 2027 at 16:00 UTC. Keep the site freely accessible through January 19 at 01:00 UTC.

- Local scripted check passed. HTTPS warning on loopback. The local real-model check passed with the governed Entra route. Verify the specification at the start of the submission period, public HTTPS, CORS, worker headers and full checker against the eventual public build.
- Obtain permission before publication. Confirm eligibility, attribution, license terms, rights to footage and third-party marks. Explain new work during the submission window. Prepare English instructions and description, screenshots and a public YouTube walkthrough under two minutes with browser footage and entrant narration. Registration, hosting, recording and submission remain open.
- Demonstrate implementation through the actual network action. Show design through the keyless decision path. Establish impact with scoped evidence. Explain originality through patch-specific rejection of stale results. Share reusable tooling after review.

## Buyer walkthrough

Start with the operations manager's question, “Which tasks can we put in the first pilot?” Show the complete inventory, including manual steps. Narrow to reads with every recorded attempt verified. Point out that a single success is weak evidence. Download the shortlist. Change one patch in a disposable copy and show the build rejecting stale evidence. The decision is a test scope, never permission to deploy.

For a customer pilot, compare the same task mix with and without assistance. Record correct completions per attempt, elapsed operator time including review, escalations and errors. Compare median paired time and report sample sizes. Stop on unauthorized access. Do not estimate savings until a measured baseline exists.
