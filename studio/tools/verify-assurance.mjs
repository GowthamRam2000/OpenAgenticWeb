#!/usr/bin/env node
// Offline verifier for an OpenAgenticWeb assurance pack. Node built-ins only:
// copy this one file anywhere and run it with no network and no install.
//   node verify-assurance.mjs <pack-dir> [--pin <hub-key-id>]... [--controls <list.json>] [--strict]
import { createHash, createPublicKey, verify } from 'node:crypto'
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const HEX = /^[a-f0-9]{64}$/

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .filter((k) => value[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonical(value[k]))
        .join(',') +
      '}'
    )
  return JSON.stringify(value)
}
const thumbprint = (x) =>
  createHash('sha256')
    .update('{"crv":"Ed25519","kty":"OKP","x":"' + x + '"}')
    .digest('base64url')
function signed(bytes, signature, jwk) {
  if (typeof signature !== 'string' || !jwk) return false
  try {
    return verify(
      null,
      Buffer.from(bytes),
      createPublicKey({
        key: { kty: 'OKP', crv: 'Ed25519', x: jwk.x },
        format: 'jwk',
      }),
      Buffer.from(signature, 'base64url'),
    )
  } catch {
    return false
  }
}
const lines = (text) =>
  text.trim()
    ? text
        .trimEnd()
        .split('\n')
        .map((l) => JSON.parse(l))
    : []
function walk(dir, base = dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory()
      ? walk(path, base)
      : [relative(base, path).split('\\').join('/')]
  })
}

export function verifyPack(dir, { pins = [], strict = false, controls } = {}) {
  dir = resolve(dir)
  const results = []
  const report = (status, item, detail) =>
    results.push({ status, item, detail })
  const pass = (ok, item, good, bad = good) =>
    report(ok ? 'PASS' : 'FAIL', item, ok ? good : bad)
  const file = (path) => readFileSync(join(dir, path))
  const json = (path) => JSON.parse(file(path))
  const has = (path) => existsSync(join(dir, path))
  const done = () => ({
    results,
    ok: !results.some(
      (r) => r.status === 'FAIL' || (strict && r.status === 'ABSENT'),
    ),
  })
  let manifest, manifestBytes, keys
  try {
    manifestBytes = file('manifest.json')
    manifest = JSON.parse(manifestBytes)
    keys = json('keys.json').keys
    if (manifest.schema !== 'oaw.assurance-pack/v1' || !Array.isArray(keys))
      throw Error('unknown schema')
  } catch (e) {
    report('FAIL', 'pack.structure', e.message)
    return done()
  }

  // Keys: every kid must be the RFC 7638 thumbprint of its own public key.
  const byKid = new Map()
  let keysOk = keys.length > 0
  for (const k of keys) {
    const ok =
      k?.kty === 'OKP' && k.crv === 'Ed25519' && thumbprint(k.x) === k.kid
    pass(
      ok,
      'keys.public',
      k?.name + ' ' + k?.kid,
      'thumbprint mismatch ' + k?.kid,
    )
    if (ok) byKid.set(k.kid, k)
    else keysOk = false
  }
  const hub = byKid.get(manifest.keys?.hub)
  if (hub?.name !== 'hub') {
    report('FAIL', 'keys.hub', 'manifest names no valid hub key')
    return done()
  }
  if (pins.length)
    pass(
      pins.includes(hub.kid),
      'trust.anchor',
      'hub key ' + hub.kid + ' matches a pinned key',
      'hub key ' + hub.kid + ' is not pinned; pack was signed by another key',
    )
  else
    report(
      'NOTE',
      'trust.anchor',
      'hub key ' +
        hub.kid +
        ' not pinned; pass --pin <kid> obtained out of band',
    )
  let sig = {}
  try {
    sig = json('manifest.sig.json')
  } catch {}
  pass(
    sig.keyId === hub.kid && signed(manifestBytes, sig.signature, hub),
    'manifest.signature',
    'Ed25519 signature by hub over manifest.json',
    'manifest.json signature invalid',
  )

  // Every byte in the pack is listed and digested; nothing extra is allowed.
  const listed = manifest.files || {}
  const present = walk(dir).filter(
    (p) => p !== 'manifest.json' && p !== 'manifest.sig.json',
  )
  const bad = [
    ...present
      .filter((p) => !Object.hasOwn(listed, p))
      .map((p) => p + ' unlisted'),
    ...Object.keys(listed)
      .filter((p) => !present.includes(p))
      .map((p) => p + ' missing'),
    ...present
      .filter((p) => Object.hasOwn(listed, p) && sha256(file(p)) !== listed[p])
      .map((p) => p + ' digest mismatch'),
  ]
  pass(
    !bad.length,
    'files.digests',
    present.length + ' files match manifest SHA-256',
    bad.join('; '),
  )

  const release = manifest.release || {}
  const digest = release.digest
  const items = new Map()
  const item = (status, id, detail) => {
    items.set(id, status)
    report(status, id, detail)
  }
  // Release identity.
  try {
    const state = json('release/state.json')
    const patch = sha256(file('release/conversion.patch'))
    item(
      HEX.test(digest) &&
        state.digest === digest &&
        state.revision === release.revision &&
        state.title === release.title
        ? 'PASS'
        : 'FAIL',
      'release.digest',
      release.title + ' ' + digest,
    )
    item(
      patch === digest && release.patchSha256 === patch ? 'PASS' : 'FAIL',
      'release.patch',
      'conversion.patch sha256 ' + patch,
    )
  } catch (e) {
    item('FAIL', 'release.digest', e.message)
  }
  // Tests: evidence files must be bound to this digest and self-consistent.
  try {
    const trial = json('release/trial-report.json')
    const bench = json('release/benchmarks.json')
    const ready = json('release/readiness.json')
    const state = json('release/state.json')
    const verified = trial.tasks.filter((t) => t.status === 'verified').length
    // Recorded failures fail the item: the pack must not launder them.
    const ok =
      [trial, bench, ready].every((r) => r.digest === digest) &&
      trial.verified === verified &&
      trial.failed === trial.attempted - trial.verified &&
      trial.failed === 0 &&
      bench.allMeasurementsUnchanged === true
    item(
      ok ? 'PASS' : 'FAIL',
      'tests.results',
      'trial ' +
        trial.verified +
        '/' +
        trial.attempted +
        ' verified, ' +
        state.checks.length +
        ' browser checks, readiness ' +
        ready.score +
        ', measurements unchanged ' +
        bench.allMeasurementsUnchanged,
    )
  } catch (e) {
    item('FAIL', 'tests.results', e.message)
  }
  // Safety: only checks bound to this digest, plus platform-wide checks.
  try {
    const safety = json('safety.json')
    const bound = safety.checks.filter((c) => c.digest)
    if (bound.some((c) => c.digest !== digest))
      item('FAIL', 'safety.results', 'check bound to another release')
    else if (!bound.length)
      item('ABSENT', 'safety.results', 'no safety check ran on this digest')
    else
      item(
        safety.checks.every((c) => c.passed === true) ? 'PASS' : 'FAIL',
        'safety.results',
        safety.checks.filter((c) => c.passed).length +
          '/' +
          safety.checks.length +
          ' checks passed (' +
          bound.length +
          ' on this digest)',
      )
  } catch (e) {
    item('FAIL', 'safety.results', e.message)
  }
  // Permission and policy change log: hash chain as written by policy.mjs.
  try {
    const rows = lines(file('policy/changes.jsonl').toString())
    let previousHash = null
    for (const { entryHash, ...entry } of rows) {
      if (
        entry.previousHash !== previousHash ||
        sha256(JSON.stringify(entry)) !== entryHash
      )
        throw Error('policy chain broken at ' + entryHash)
      previousHash = entryHash
    }
    if (!rows.length)
      item('ABSENT', 'policy.changelog', 'no permission changes recorded')
    else
      item(
        'PASS',
        'policy.changelog',
        rows.length +
          ' chained changes, ' +
          rows.filter((r) => r.digest === digest).length +
          ' on this digest',
      )
  } catch (e) {
    item('FAIL', 'policy.changelog', e.message)
  }
  // Rollback: sealed prior versions whose patch bytes still hash to their name.
  try {
    const versions = has('rollback')
      ? readdirSync(join(dir, 'rollback')).filter((d) => HEX.test(d))
      : []
    for (const v of versions) {
      const seal = json('rollback/' + v + '/seal.json')
      const ok =
        sha256(file('rollback/' + v + '/conversion.patch')) === v &&
        json('rollback/' + v + '/state.json').digest === v &&
        ['state.json', 'conversion.patch'].every(
          (f) => seal[f] === sha256(file('rollback/' + v + '/' + f)),
        )
      if (!ok) throw Error('sealed version ' + v + ' altered')
    }
    let baseline = null
    if (has('rollback/baseline/state.json')) {
      baseline = json('rollback/baseline/state.json').digest
      if (sha256(file('rollback/baseline/conversion.patch')) !== baseline)
        throw Error('baseline patch altered')
    }
    const target = versions.find(
      (v) => v !== digest && (!baseline || v === baseline),
    )
    if (target)
      item(
        'PASS',
        'rollback.proof',
        'sealed rollback target ' +
          target +
          ' (' +
          versions.length +
          ' sealed)',
      )
    else
      item('ABSENT', 'rollback.proof', 'no sealed earlier version to restore')
  } catch (e) {
    item('FAIL', 'rollback.proof', e.message)
  }
  // Peer receipts: chained, each signed by its own peer key over previousHash.
  try {
    const chain = json('peer-receipts.json')
    let previousHash = null,
      ok = chain.length > 0
    chain.forEach((entry, i) => {
      const { network, peerOrigin, receipt, receiptHash } = entry
      const { signature, ...body } = receipt
      const key = byKid.get(receipt.keyId)
      const evidence = file('peers/' + network + '.evidence.json')
      const checks = {
        chain: entry.previousHash === previousHash,
        hash:
          receiptHash ===
          sha256(
            JSON.stringify({
              network,
              peerOrigin,
              previousHash: entry.previousHash,
              receipt,
            }),
          ),
        binding:
          receipt.previousHash === entry.previousHash &&
          receipt.network === network &&
          receipt.peerOrigin === peerOrigin,
        key:
          key?.name === network && manifest.keys.peers?.[network] === key.kid,
        signature: signed(canonical(body), signature, key),
        evidence: sha256(evidence) === receipt.evidenceSha256,
        release: receipt.releases.some((r) => r.digest === digest),
      }
      const failed = Object.keys(checks).filter((k) => !checks[k])
      if (failed.length) ok = false
      pass(
        !failed.length,
        'peer.receipt[' + i + ']',
        network + ' signed by ' + receipt.keyId,
        network + ' failed: ' + failed.join(', '),
      )
      previousHash = receiptHash
    })
    pass(
      ok && manifest.peerChainHead === previousHash,
      'peer.receipts',
      chain.length + ' signed receipts, chain head matches manifest',
      'chain invalid or head differs from manifest',
    )
    const valid = ok && manifest.peerChainHead === previousHash
    // Receipts signed on the hub's own host prove integrity, not independence.
    if (valid && manifest.peerReceiptSource !== 'live')
      report(
        'NOTE',
        'peer.independence',
        'receipts were signed with peer keys held on the hub host (' +
          manifest.peerReceiptSource +
          '); controls needing independent parties stay unmet',
      )
    items.set(
      'peer.receipts',
      valid
        ? manifest.peerReceiptSource === 'live'
          ? 'PASS'
          : 'LOCAL'
        : 'FAIL',
    )
  } catch (e) {
    item('FAIL', 'peer.receipts', e.message)
  }
  // Pilot charters: hub-signed, hash-chained ledger rows.
  try {
    if (!has('charters.jsonl')) {
      item('ABSENT', 'pilot.charters', 'no charter ledger supplied')
    } else {
      const rows = lines(file('charters.jsonl').toString())
      let previousHash = null
      for (const { receiptHash, ...record } of rows) {
        const { signature, ...body } = record
        if (
          sha256(JSON.stringify(record)) !== receiptHash ||
          record.previousHash !== previousHash ||
          record.keyId !== hub.kid ||
          !signed(canonical(body), signature, hub)
        )
          throw Error('charter ' + record.charterId + ' invalid')
        previousHash = receiptHash
      }
      const mine = rows.filter((r) => r.digest === digest).length
      item(
        mine ? 'PASS' : 'ABSENT',
        'pilot.charters',
        rows.length + ' signed charters, ' + mine + ' on this digest',
      )
    }
  } catch (e) {
    item('FAIL', 'pilot.charters', e.message)
  }
  items.set('keys.public', keysOk ? 'PASS' : 'FAIL')
  // Controls: the customer's list, mapped to the item results above.
  try {
    const sourceBytes = file('controls-source.json')
    if (controls)
      pass(
        sha256(readFileSync(controls)) === sha256(sourceBytes),
        'controls.source',
        'pack uses the supplied control list',
        'pack control list differs from ' + controls,
      )
    const source = JSON.parse(sourceBytes)
    const map = json('controls.json')
    if (map.sourceSha256 !== sha256(sourceBytes))
      throw Error('controls.json is not derived from controls-source.json')
    for (const control of source.controls) {
      const row = map.controls.find((c) => c.id === control.id)
      const unknown = control.evidence.filter((id) => !items.has(id))
      if (
        !row ||
        unknown.length ||
        canonical(row.items) !== canonical(control.evidence)
      ) {
        report(
          'FAIL',
          'control ' + control.id,
          'mapping missing or altered ' + unknown.join(','),
        )
        continue
      }
      const states = control.evidence.map((id) => items.get(id))
      // A control passes only when every mapped item passes.
      report(
        states.includes('FAIL')
          ? 'FAIL'
          : states.every((s) => s === 'PASS')
            ? 'PASS'
            : 'ABSENT',
        'control ' + control.id,
        control.title +
          ' <- ' +
          control.evidence.map((id, i) => id + ':' + states[i]).join(', '),
      )
    }
  } catch (e) {
    report('FAIL', 'controls', e.message)
  }
  return done()
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  const args = process.argv.slice(2)
  const pins = [],
    options = { pins }
  let dir
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--pin') pins.push(args[++i])
    else if (args[i] === '--controls') options.controls = args[++i]
    else if (args[i] === '--strict') options.strict = true
    else dir = args[i]
  }
  if (!dir) {
    console.error(
      'Usage: node verify-assurance.mjs <pack-dir> [--pin <kid>]... [--controls <list.json>] [--strict]',
    )
    process.exit(2)
  }
  const { results, ok } = verifyPack(dir, options)
  for (const r of results)
    console.log(r.status.padEnd(6) + ' ' + r.item.padEnd(22) + ' ' + r.detail)
  const count = (s) => results.filter((r) => r.status === s).length
  console.log(
    'RESULT ' +
      (ok ? 'PASS' : 'FAIL') +
      ' ' +
      count('PASS') +
      ' passed, ' +
      count('FAIL') +
      ' failed, ' +
      count('ABSENT') +
      ' absent' +
      (options.strict ? ' (strict)' : ''),
  )
  process.exit(ok ? 0 : 1)
}
