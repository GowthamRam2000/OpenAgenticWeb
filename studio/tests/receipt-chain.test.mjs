import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

const keys = mkdtempSync(join(tmpdir(), "oaw-receipt-keys-"));
process.env.OAW_KEY_DIR = keys;
test.after(() => rmSync(keys, { recursive: true, force: true }));

const { canonical, jwks, peerReceipt, signer } =
  await import("../server/signing.mjs");
const { canonical: browserCanonical, verifyReceipts } =
  await import("../challenge/site/telemetry.js");

const names = [
  "governance_verifier",
  "kanboard_peer",
  "datasette_peer",
  "retailcheck_peer",
];
const peers = names.map((name, i) => [name, "http://127.0.0.1:" + (5601 + i)]);
const evidenceFor = (name) =>
  JSON.stringify([{ title: name, digest: "sha256:" + name.length }]);

// A fake network of peers that answers like challenge/peer-server.mjs.
// `tamper` rewrites one peer's response to simulate a dishonest peer.
function network(tamper = {}) {
  const sites = new Map(
    peers.map(([name, origin]) => [
      origin,
      { name, origin, key: signer(name), evidence: evidenceFor(name) },
    ]),
  );
  return async (url) => {
    const { origin, pathname, searchParams } = new URL(url);
    const site = sites.get(origin);
    const change = tamper[site?.name] ?? {};
    let body;
    if (pathname === "/evidence-receipt.json")
      body = JSON.stringify(
        (change.receipt ?? ((r) => r))(
          peerReceipt(change.signWith ? signer(change.signWith) : site.key, {
            network: site.name,
            peerOrigin: origin,
            evidence: site.evidence,
            previousHash: change.ignorePrevious
              ? null
              : searchParams.get("previousHash"),
          }),
        ),
      );
    else if (pathname === "/.well-known/oaw-keys.json")
      body = JSON.stringify(
        jwks(change.publish ? signer(change.publish).jwk : site.key.jwk),
      );
    else if (pathname === "/evidence-digests.json")
      body = change.evidence ?? site.evidence;
    else return new Response(null, { status: 404 });
    return new Response(body, { status: 200 });
  };
}

const sha = (text) => createHash("sha256").update(text).digest("hex");

test("Browser canonical form matches signing.mjs byte for byte", () => {
  const value = { b: [1, { z: null, a: "x" }], a: undefined, c: 'é"' };
  assert.equal(browserCanonical(value), canonical(value));
});

test("A chain of honest peers verifies with WebCrypto Ed25519", async () => {
  const result = await verifyReceipts(peers, { fetch: network() });
  assert.equal(result.verified, true);
  assert.equal(result.path, "browser");
  assert.equal(result.count, 4);
  // Same chain rule as server/assurance.mjs.
  let previousHash = null;
  for (const [i, entry] of result.chain.entries()) {
    assert.equal(entry.network, names[i]);
    assert.equal(entry.previousHash, previousHash);
    assert.equal(entry.receipt.previousHash, previousHash);
    const { receiptHash, ...rest } = entry;
    previousHash = sha(JSON.stringify(rest));
    assert.equal(receiptHash, previousHash);
  }
  assert.equal(result.head, previousHash);
});

for (const [label, tamper, pattern] of [
  [
    "a forged signature",
    {
      kanboard_peer: {
        receipt: (r) => ({
          ...r,
          signature:
            (r.signature[0] === "A" ? "B" : "A") + r.signature.slice(1),
        }),
      },
    },
    /kanboard_peer signature failed/,
  ],
  [
    "an edited receipt body",
    { datasette_peer: { receipt: (r) => ({ ...r, issuedAt: "2000-01-01" }) } },
    /datasette_peer signature failed/,
  ],
  [
    "a peer that ignores the previous link",
    { datasette_peer: { ignorePrevious: true } },
    /datasette_peer receipt does not match/,
  ],
  [
    "a receipt signed by another peer key",
    { retailcheck_peer: { signWith: "kanboard_peer" } },
    /retailcheck_peer receipt does not match/,
  ],
  [
    "a receipt naming a key the peer does not publish",
    {
      governance_verifier: {
        receipt: (r) => ({ ...r, keyId: "not-a-thumbprint" }),
        publish: "governance_verifier",
      },
    },
    /governance_verifier receipt does not match/,
  ],
  [
    "changed evidence bytes",
    { kanboard_peer: { evidence: "[]" } },
    /kanboard_peer evidence changed/,
  ],
])
  test("Verification fails on " + label, async () => {
    await assert.rejects(
      verifyReceipts(peers, { fetch: network(tamper) }),
      pattern,
    );
  });

test("Reordered peers break the chain", async () => {
  const swapped = [peers[1], peers[0], ...peers.slice(2)].map(([, o], i) => [
    names[i],
    o,
  ]);
  await assert.rejects(
    verifyReceipts(swapped, { fetch: network() }),
    /receipt does not match/,
  );
});

test("A key id mismatch inside the published key set fails", async () => {
  const fetch = network();
  const lying = async (url, init) => {
    const r = await fetch(url, init);
    if (!url.endsWith("/oaw-keys.json")) return r;
    const body = await r.json();
    body.keys[0] = { ...body.keys[0], x: signer("other").jwk.x };
    return new Response(JSON.stringify(body));
  };
  await assert.rejects(
    verifyReceipts(peers, { fetch: lying }),
    /key id mismatch/,
  );
});

test("An unreachable peer fails instead of passing", async () => {
  const fetch = network();
  await assert.rejects(
    verifyReceipts(peers, {
      fetch: (url, init) =>
        url.includes(":5603")
          ? Promise.resolve(new Response(null, { status: 503 }))
          : fetch(url, init),
    }),
    /answered 503/,
  );
  await assert.rejects(verifyReceipts([], { fetch }), /No peers/);
});

test("Missing Ed25519 surfaces as NotSupportedError for the hub fallback", async () => {
  const { subtle } = globalThis.crypto;
  const legacy = {
    digest: (...a) => subtle.digest(...a),
    importKey: async () => {
      throw new DOMException("Unrecognized name", "NotSupportedError");
    },
    verify: async () => true,
  };
  await assert.rejects(
    verifyReceipts(peers, { fetch: network(), subtle: legacy }),
    (e) => e.name === "NotSupportedError",
  );
  await assert.rejects(
    verifyReceipts(peers, { fetch: network(), subtle: null }),
    (e) => e.name === "NotSupportedError",
  );
});
