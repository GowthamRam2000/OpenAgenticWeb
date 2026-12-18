// Replay saved evidence locally. The clock is deliberately slowed for inspection.
// `check` verifies live peer signatures; until it resolves true the saved
// answers stay "checked", never "signed".
export function telemetry(svg, play, status, ms, receipts, check) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const branches = svg.querySelectorAll('[data-route]')
  function isolate() {
    const node =
      svg.querySelector('[role=button]:focus-visible') ||
      svg.querySelector('[role=button]:hover')
    const route = node?.dataset.route
    for (const part of branches) {
      const key = part.dataset.route
      part.classList.toggle(
        'quiet',
        Boolean(
          route &&
          key !== route &&
          key !== 'hub' &&
          !(route.startsWith('in') && key.startsWith('out')) &&
          !(route.startsWith('out') && key.startsWith('in')) &&
          !(route === 'hub' && !key.startsWith('local')),
        ),
      )
    }
  }
  const events = ['pointerover', 'pointerleave', 'focusin', 'focusout']
  for (const event of events) svg.addEventListener(event, isolate)
  let timer, pending
  async function finish() {
    clearTimeout(timer)
    svg.dataset.phase = 'done'
    const checked = receipts + ' checked answers · ' + ms + ' ms'
    status.textContent = pending ? 'Checking signatures' : checked
    const result = await pending?.catch(() => null)
    pending = null
    status.dataset.signatures = result?.verified ? result.path : 'unverified'
    status.textContent = result?.verified
      ? result.count + ' signed answers · ' + result.ms + ' ms'
      : checked
    play.disabled = false
  }
  function start() {
    play.disabled = true
    delete status.dataset.signatures
    pending = check?.()
    if (motion.matches) return finish()
    const sequence = [
      ['input', 'MCP · A2A · Hub', 480],
      ['route', 'Coordinator', 380],
      ['consent', 'Per-origin consent', 550],
      ['peers', 'Four peers in parallel', 480],
    ]
    function advance() {
      if (!sequence.length || motion.matches) return finish()
      const [phase, label, delay] = sequence.shift()
      svg.style.setProperty('--phase-duration', delay + 'ms')
      svg.dataset.phase = phase
      status.textContent = label
      timer = setTimeout(advance, delay)
    }
    advance()
  }
  play.addEventListener('click', start)
  return () => {
    clearTimeout(timer)
    play.removeEventListener('click', start)
    for (const event of events) svg.removeEventListener(event, isolate)
  }
}

export function nodeLabel(name) {
  return (
    {
      coordinator: 'Coordinator',
      coverage_auditor: 'Coverage auditor',
      readiness_architect: 'Readiness architect',
      outcome_analyst: 'Outcome analyst',
      governance_verifier: 'Governance verifier',
      kanboard_peer: 'Kanboard peer',
      datasette_peer: 'Datasette peer',
      retailcheck_peer: 'RetailCheck peer',
    }[name] ?? name
  )
}
// Capture the previous segment before the view commits the new selection.
export function slideSelection(event) {
  const next = event.target.closest('button[aria-pressed=false]')
  if (
    !next ||
    !next.parentElement.matches('.segments,.filters,#evidence .toolbar')
  )
    return
  const previous = next.parentElement.querySelector('[aria-pressed=true]')
  if (!previous || matchMedia('(prefers-reduced-motion: reduce)').matches)
    return
  const from = previous.getBoundingClientRect()
  const to = next.getBoundingClientRect()
  next.style.setProperty('--offset', from.left - to.left + 'px')
  next.style.setProperty('--ratio', from.width / to.width)
}

// Sorted-key JSON, byte-identical to canonical() in server/signing.mjs.
export function canonical(value) {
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

const encoder = new TextEncoder()
const hex = (bytes) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  )
const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
const unb64url = (text) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  )

// Fetch each peer's signed evidence receipt, chained in order, and verify it
// against the key that peer publishes. The chain rule matches
// server/assurance.mjs: the next previousHash is the SHA-256 of the entry
// {network, peerOrigin, previousHash, receipt}. Throws NotSupportedError when
// this runtime has no Ed25519 WebCrypto, so the caller can ask the hub.
export async function verifyReceipts(peers, options = {}) {
  const {
    fetch: get = globalThis.fetch,
    subtle = globalThis.crypto?.subtle,
    timeout = 8000,
  } = options
  if (!peers.length) throw Error('No peers to verify')
  if (!subtle) throw new DOMException('No WebCrypto', 'NotSupportedError')
  const sha256 = async (bytes) => hex(await subtle.digest('SHA-256', bytes))
  const started = performance.now()
  const fetched = async (url, as) => {
    const r = await get(url, {
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeout),
    })
    if (!r.ok) throw Error(new URL(url).origin + ' answered ' + r.status)
    return as === 'json' ? r.json() : new Uint8Array(await r.arrayBuffer())
  }
  let previousHash = null
  const chain = []
  for (const [network, peerOrigin] of peers) {
    const [receipt, { keys }, evidence] = await Promise.all([
      fetched(
        peerOrigin +
          '/evidence-receipt.json' +
          (previousHash ? '?previousHash=' + previousHash : ''),
        'json',
      ),
      fetched(peerOrigin + '/.well-known/oaw-keys.json', 'json'),
      fetched(peerOrigin + '/evidence-digests.json'),
    ])
    const { signature, ...record } = receipt
    const jwk = keys?.find((k) => k.kid === record.keyId)
    if (
      record.type !== 'oaw.peer-receipt/v1' ||
      record.network !== network ||
      record.peerOrigin !== peerOrigin ||
      record.previousHash !== previousHash ||
      typeof signature !== 'string' ||
      jwk?.kty !== 'OKP' ||
      jwk.crv !== 'Ed25519' ||
      typeof jwk.x !== 'string'
    )
      throw Error(network + ' receipt does not match its request')
    const thumbprint = b64url(
      await subtle.digest(
        'SHA-256',
        encoder.encode('{"crv":"Ed25519","kty":"OKP","x":"' + jwk.x + '"}'),
      ),
    )
    if (thumbprint !== jwk.kid) throw Error(network + ' key id mismatch')
    if ((await sha256(evidence)) !== record.evidenceSha256)
      throw Error(network + ' evidence changed')
    // Only an unsupported algorithm escapes as NotSupportedError.
    const key = await subtle.importKey(
      'jwk',
      { kty: 'OKP', crv: 'Ed25519', x: jwk.x },
      { name: 'Ed25519' },
      false,
      ['verify'],
    )
    let valid = false
    try {
      valid = await subtle.verify(
        { name: 'Ed25519' },
        key,
        unb64url(signature),
        encoder.encode(canonical(record)),
      )
    } catch {}
    if (!valid) throw Error(network + ' signature failed')
    const entry = { network, peerOrigin, previousHash, receipt }
    previousHash = await sha256(encoder.encode(JSON.stringify(entry)))
    chain.push({ ...entry, receiptHash: previousHash })
  }
  return {
    verified: true,
    path: 'browser',
    count: chain.length,
    ms: +(performance.now() - started).toFixed(1),
    head: previousHash,
    chain,
  }
}
