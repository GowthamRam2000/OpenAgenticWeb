# Sprint 9 verification

The [official scripted check](sprint9-conformance.txt) passed on the four-peer Flagship at http://127.0.0.1:4514/. The checker declined the charter and observed no submission.

```text
PASS    P4 page.asks: The page asks before an action marked irreversible (§3.1)
```

R1 and P5 passed. All five bundles matched the upstream runtime byte for byte. S2 warned about loopback HTTP. P2 remained informational because the run used `--local-site --scripted-only`. SQLite showed $1.255587 spent and $0 reserved before and after verification.

| Verification | Result |
| --- | --- |
| Bridge tests | 6/6 |
| Studio tests, including four new integration tests | 72/72 |
| AgentsReady local audit | 100/100 |
| Production build | Passed with dependency warnings |

## Operating notes

- GET `/api/policy` returns the active digest, matrix and audit. POST `{name, tier, digest}` to the same route. Chrome's WebMCP events confirmed live removal, persistence across reload and restoration. The append-only journal records each change against the patch digest.
- The sandbox action `commit_approved_task_draft` defaults to disabled. Enable `approved_write` and retain `draft_task_title` at draft to run `node server/transactions.mjs` from Studio. The terminal asks for approval of the exact destination and arguments. Tests supplied the approval callback. Missing or mismatched approval and a private-project save (HTTP 403) left eight business tables unchanged. One approved save inserted one verified task. Replay failed and the fixture was discarded.
- The browser reviews public charter details before POST. WebMCP returns declined and WWAW retains its native cancelled receipt. The server checks origin, release evidence and request ID, then appends a hash-linked receipt. Browser consent is not server-side user authentication.
- From Studio, run `node challenge/server.mjs "$(node challenge/build.mjs)"`. In separate terminals run `node challenge/peer-server.mjs "$(PEER_NAME=kanboard_peer node challenge/peer-build.mjs)"` for each of `governance_verifier`, `kanboard_peer`, `datasette_peer` and `retailcheck_peer` on ports 4515–4518 respectively. Set `FEDERATION_PEERS` to a JSON object mapping those names to origins to override the defaults. Setting only `PEER_ORIGIN` retains single-peer mode.
- Trust lab requested consent separately for each origin. Four declines caused zero peer requests. Four approvals produced six locally chained bridge receipts with the private review ID withheld. Peers revalidate recorded release evidence on each evidence request.
