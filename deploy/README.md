# Two-origin HTTPS deployment

**S2 is open.** These instructions start a deployment. Builds, DNS and certificate issuance can exceed 60 seconds. Hosting can incur charges. Use two reserved hostnames and an authorized repository. TLS terminates at the provider. Each process builds at startup and binds to 0.0.0.0 on the injected PORT (default 8080). Without public configuration the Node servers default to loopback.

## Prepare once

Use Node 24.20+ and the [pinned reference checkout](../README.md). From the repository root, replace both example domains with actual HTTPS origins without paths or trailing slashes. The same pair goes to both services. PUBLIC_ORIGIN always means the hub.

```sh
export PUBLIC_ORIGIN=https://hub.example.com PEER_ORIGIN=https://verifier.example.com
(cd studio && npm ci && npm run build:public)
```

The command prints the hub and peer directories under studio/runs. Each contains public discovery files. Keep the reference runtime unchanged. It contains generic loopback detection code. Never serve the repository root, raw release reports, private ledger or Studio. The [Docker context](../.dockerignore) excludes checkouts and credentials. Both images fetch the pinned runtime and verify synthetic release inputs at startup.

## 60-second launch checklist

Choose one path. Provision accounts, domains, registry access and CLI authentication beforehand.

- **Render** — In [Blueprints](https://render.com/docs/blueprint-spec), choose New Blueprint, connect the repository and set the blueprint path to `deploy/render.yaml`. Enter both origins for each service, review the plan and apply. Attach the reserved domains to their respective services. If Render assigned different domains, update both services and redeploy.
- **Fly.io** — Create two uniquely named apps with `fly apps create NAME` and set HUB and VERIFIER to those app names. Use their https://NAME.fly.dev origins or mapped domains. Launch both with `deploy/publish.sh fly` using the [Fly CLI](https://fly.io/docs/flyctl/deploy/).
- **Cloud Run** — Select the project with gcloud, enable Cloud Run and Artifact Registry and authenticate Docker for the registry host. Export REGION, REGISTRY (for example `us-central1-docker.pkg.dev/PROJECT/REPOSITORY`), HUB and VERIFIER (service names). Use mapped domains or reserved service URLs. Run `deploy/publish.sh run` to build and push Linux images with Buildx and [deploy public services](https://cloud.google.com/run/docs/deploying).

## Verify before submission

```sh
curl -fsS "$PEER_ORIGIN/agent-manifest.json"
curl -fsS "$PUBLIC_ORIGIN/links.json"
curl -fsSI "$PUBLIC_ORIGIN/runtime/sandbox-worker.js"
node benchmark/upstream/conformance/check_site.mjs "$PUBLIC_ORIGIN/" --scripted-only
```

Check CORS, worker CSP and the exact peer URL. In Chrome open Network permissions and approve a digest audit. The peer runs under the caller's router. Public Admin routes are disabled. Keyless review works with inference off. **A static or inference-off deployment cannot establish a live P2 pass.** Before paid testing, arrange separate authorization, a compatible server-side router, quotas and durable settings and budget storage. For the existing Azure chat route mount an administrator-approved settings file via OAW_ADMIN_SETTINGS in a private writable directory, supply PILOT_AZURE_RESOURCE and PILOT_AZURE_KEY as server secrets, and use a persisted OAW_BUDGET_DB. Keep a single writer deployment with a durable volume or use a shared metering service. The local SQLite cap cannot coordinate independent replicas. The process also limits calls to 24. Validate capacity through judging. Only after approval repeat the checker without --scripted-only and save the new public logs. No keys belong in site files.
