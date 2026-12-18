# Sprint 5 verification

The flagship combines Kanboard (11/12 workflows), Datasette (6/7) and RetailCheck (6/9). Synthetic trials verified 23 of 23 attempted tasks. Kanboard and Datasette have pinned baselines. RetailCheck has no prior release in the baseline collection. The second origin recomputes hashes against the same local release collection. This checks evidence consistency without independent source attestation.

| Check | Result |
| --- | --- |
| [Upstream Stage 1 scripted](flagship-conformance.txt) | PASS with `--local-site --scripted-only` |
| [Upstream Stage 1 real model](flagship-conformance-live.txt) | PASS with `--local-site`, P2 HTTP 200 |
| AgentsReady on http://127.0.0.1:4514/ | 100/100, Agent-ready |
| WWAW §6 | 7/7 passed, plus readiness |
| Requested Studio suite | 54/54 passed |
| Bridge | 5/5 passed |
| Studio production build | Passed |

Both official checks warned about loopback HTTP. Public HTTPS remains untested. Both runtime copies matched upstream byte for byte. The validator exercised coverage and declined the peer. Separate browser tests exercised all three specialists through scripted router responses. The live peer audit delegated to the integrity checker and returned both digest and policy evidence.

The first live attempt returned HTTP 502 on the Azure chat endpoint. The successful run used the governed Responses API via Entra. Five settled oaw-sol calls covered one official request and four peer requests. SQLite recorded $0.016740 additional spend and $1.254711 cumulative spend with zero held. Live inference was disabled immediately after verification.

See the [run instructions](../challenge/README.md) and [bridge guide](../../packages/wwaw-webmcp-bridge/README.md).
