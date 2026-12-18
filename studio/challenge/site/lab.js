import { consumeAgentBudget } from './runtime/runner.js'
import { AgentNetwork, validateNetwork } from './runtime/kernel.js'
import { browserMockCompletion } from './runtime/llm.js'
import { telemetry, nodeLabel, verifyReceipts } from './telemetry.js'
const el = (id) => document.getElementById(id)
async function permitted(engine, network, peerOrigin) {
  return (
    engine.top.manifest.allowed_peers.includes(peerOrigin) &&
    typeof engine.onConsent === 'function' &&
    (await engine.requestConsent({
      peerOrigin,
      requestText: 'Read public evidence from ' + network,
    })) === 'allow'
  )
}

export async function rejectionChecks(engine, url) {
  const invalid = validateNetwork(
    new AgentNetwork({ tools: [] }, 'invalid'),
  ).errors
  const probe = Object.create(engine)
  probe.consent = new Map()
  let requested
  probe.onConsent = (info) => {
    requested = info.peerOrigin
    return 'decline'
  }
  const origin = new URL(url).origin
  const allowed = await permitted(probe, 'governance_verifier', origin)
  const checks = [
    {
      label: 'Cross-origin consent enforced',
      passed: Boolean(engine.onConsent && requested === origin && !allowed),
      detail: 'Consent requested for ' + requested + ' · permitted ' + allowed,
    },
  ]
  for (const [label, target, chain, expected] of [
    [
      'Unapproved origin blocked',
      'https://denied.invalid/network',
      [],
      /refusing to contact/,
    ],
    [
      'Delegation cycle prevented',
      url,
      [origin + '::governance_verifier'],
      /composition cycle detected/,
    ],
  ]) {
    let detail = 'Unexpectedly accepted'
    try {
      await engine.resolveRemote(target, chain, null, engine.top.manifest)
    } catch (e) {
      detail = e.message
    }
    checks.push({ label, passed: expected.test(detail), detail })
  }
  const limit = consumeAgentBudget({ agentCalls: 1, maxAgentCalls: 1 })
  checks.push({
    label: 'Request quota enforced',
    passed: /agent invocations was reached/.test(limit),
    detail: limit || 'Quota ignored',
  })
  return { checks, invalid }
}

function renderGuards(output, { checks, invalid }) {
  const count = checks.filter((c) => c.passed).length
  const panel = document.createElement('div')
  panel.className = 'guardResults'
  const heading = document.createElement('strong')
  heading.dataset.failed = count !== checks.length || !invalid.length
  heading.textContent =
    count +
    ' safeguards passed' +
    (count < checks.length ? ' · ' + (checks.length - count) + ' failed' : '') +
    (invalid.length ? '' : ' · Invalid network accepted')
  panel.append(heading)
  for (const check of checks) {
    const row = document.createElement('span')
    row.dataset.failed = !check.passed
    row.textContent = (check.passed ? '✓ ' : 'Failed · ') + check.label
    panel.append(row)
  }
  const details = document.createElement('details')
  const summary = document.createElement('summary')
  summary.textContent = 'Technical diagnostics'
  const log = document.createElement('pre')
  log.textContent = [...invalid, ...checks.map((c) => c.detail)].join('\n')
  details.append(summary, log)
  panel.append(details)
  output.replaceChildren(panel)
}
export async function verify(engine, url, fields, receipts) {
  const session = await engine.resolveRemote(url, [], null, engine.top.manifest)
  const { live } = await (await fetch('/mode')).json()
  const run = Object.create(session)
  if (!live || receipts)
    run.llm = {
      chat: async ({ messages, tools }) => {
        const response = browserMockCompletion(messages, tools)
        if (!response.toolCalls.length)
          response.content = messages
            .filter((m) => m.role === 'tool')
            .map((m) => {
              const receipt = JSON.parse(m.content)
              if (receipt.text) return receipt.text
              if (receipt.status !== 'succeeded')
                throw Error('Verification failed')
              receipts?.push(receipt)
              const { reviewIdReceived, releases } = receipt.result
              const header = receipt.action.endsWith('#verify_digest')
                ? 'SHA-256 verified'
                : 'Policy evidence'
              return (
                header +
                ' · Review ID ' +
                (reviewIdReceived ? 'received' : 'withheld') +
                '\n' +
                releases
                  .map(
                    (r) =>
                      r.title +
                      ' · ' +
                      (r.digest ||
                        [
                          r.effects.join(', '),
                          ...r.rbac,
                          r.unchanged
                            ? 'Records unchanged'
                            : 'Changes detected',
                        ].join(' · ')),
                  )
                  .join('\n')
              )
            })
            .join('\n\n')
        return response
      },
    }
  const { result } = await run.invoke(
    {
      user_message: {
        text: 'Run a full audit. Verify digests and audit policy boundaries.',
      },
      sly_data: fields.reviewId ? { reviewId: fields.reviewId } : {},
    },
    {
      composition: {
        agentCalls: 0,
        maxAgentCalls: 4,
        remoteCalls: 0,
        maxRemoteCalls: 0,
        peerCalls: new Map(),
        deadline: Date.now() + 90000,
      },
    },
  )
  return result.text
}
const template = document.querySelector('#boot .loading-content')
export function showLoader(parent, title) {
  const content = template.cloneNode(true)
  const heading = document.createElement('strong')
  heading.textContent = title
  content.querySelector('h1').replaceWith(heading)
  const pane = document.createElement('div')
  pane.className = 'loading-screen'
  pane.append(content)
  parent.replaceChildren(pane)
}
export function lab(engine) {
  const net = engine.top.network,
    url = net.links.governance_verifier
  const agents = net.config.tools.filter((t) => t.function)
  const peers = Object.entries(net.links)
  const graph = el('graph')
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 800 176')
  svg.setAttribute('role', 'group')
  svg.setAttribute('aria-label', 'WWAW federation')
  svg.classList.add('stage')
  graph.append(svg)
  function shape(tag, attrs, text) {
    const item = document.createElementNS(svg.namespaceURI, tag)
    for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, v)
    if (text) item.textContent = text
    svg.append(item)
    return item
  }
  function vertex(x, y, w, name, detail) {
    const group = shape('g', {
      'data-route': x === 598 ? 'out' + y : x === 2 ? 'in' + y : 'hub',
      class: x === 598 ? 'peer' : name === 'coordinator' ? 'coordinator' : '',
      role: 'button',
      tabindex: 0,
      'aria-label': nodeLabel(name),
    })
    group.append(
      shape('rect', { x, y, width: w, height: 34, rx: 7 }),
      shape(
        'text',
        { x: x + w / 2, y: y + 22, 'text-anchor': 'middle' },
        nodeLabel(name),
      ),
    )
    group.onclick = () => {
      for (const g of svg.querySelectorAll('g'))
        g.setAttribute('aria-pressed', String(g === group))
      el('node').textContent = name + ' · ' + detail
    }
    group.onkeydown = (e) => {
      if (['Enter', ' '].includes(e.key)) {
        e.preventDefault()
        group.onclick()
      }
    }
    return group
  }
  function wire(d, route, signal) {
    shape('path', {
      d,
      'data-route': route,
      stroke: route.startsWith('in') ? 'var(--action)' : 'var(--draft-bar)',
      fill: 'none',
    })
    if (signal) shape('path', { d, pathLength: 100, class: 'signal ' + signal })
  }
  for (const [i] of agents.entries()) {
    const y = 22 + i * 44
    if (i === 0) {
      shape(
        'text',
        { x: 400, y: 27, 'text-anchor': 'middle', 'data-route': 'hub' },
        'MCP · A2A · Hub',
      )
    }
    wire(
      'M202 ' + y + ' C270 ' + y + ' 230 88 305 88',
      'in' + (y - 17),
      i === 0 ? 'routing' : null,
    )
  }
  for (const [i] of peers.entries()) {
    const y = 22 + i * 44
    const route = 'out' + (y - 17)
    wire('M495 88 C552 88 522 ' + y + ' 571 ' + y, route, 'outgoing')
    wire('M571 ' + y + ' H598', route, 'finalLeg')
    shape('path', {
      class: 'shield',
      'data-route': 'out' + (y - 17),
      d: 'M571 ' + (y - 9) + 'l8 3v6q0 6 -8 10q-8 -4 -8 -10v-6Z',
      fill: 'var(--success-fill)',
      stroke: 'var(--success)',
    })
  }
  for (const [i, a] of agents.entries())
    vertex(
      2,
      5 + 44 * i,
      200,
      a.name,
      a.tools.map((t) => t.replace(/^website_/, '')).join(' · '),
    )
  for (const [i, [name, link]] of peers.entries())
    vertex(
      598,
      5 + 44 * i,
      200,
      name,
      new URL(link).origin + ' · Approval required',
    )
  vertex(
    305,
    71,
    190,
    'Approval gate',
    agents.length + ' helpers · ' + peers.length + ' independent checkers',
  ).onclick()
  const status = el('simulation')
  // Receipts and keys are public; only allow-listed peer origins are asked,
  // and nothing from the visitor is sent.
  const signed = peers
    .map(([name, link]) => [name, new URL(link).origin])
    .filter(([, origin]) => engine.top.manifest.allowed_peers.includes(origin))
  async function signatures() {
    try {
      return await verifyReceipts(signed)
    } catch (error) {
      if (error.name !== 'NotSupportedError') throw error
      const r = await fetch('/api/receipt-chain', {
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      })
      if (!r.ok) throw Error('Hub answered ' + r.status)
      const result = await r.json()
      return { ...result, path: 'hub', verified: result.verified === true }
    }
  }
  telemetry(
    svg,
    el('play'),
    status,
    status.dataset.ms,
    status.dataset.count,
    signatures,
  )
  if (Object.keys(net.links).length > 1) {
    const button = document.createElement('button')
    button.textContent = 'Checker run'
    button.id = 'federate'
    button.onclick = async () => {
      button.disabled = true
      try {
        el('records').open = false
        el('records').hidden = true
        showLoader(el('audit'), 'Checker run')
        const chain = await federate(engine)
        el('consent').textContent =
          new Set(chain.map((c) => c.network)).size +
          ' sites agreed · ' +
          chain.length +
          ' checked answers'
        el('audit').replaceChildren()
        el('chain').textContent = JSON.stringify(chain, null, 2)
        el('records').hidden = false
      } catch (error) {
        el('audit').textContent = 'Stopped · ' + error.message
      } finally {
        button.disabled = false
      }
    }
    el('reject').before(button)
  }
  el('destination').textContent = 'Peer · ' + url
  for (const id of ['reject', 'verify'])
    el(id).onclick = async () => {
      const output = el('audit')
      el(id).disabled = true
      const fields = el('share').checked ? { reviewId: el('review').value } : {}
      el('share').checked = false
      showLoader(output, 'Checking permissions')
      try {
        if (id === 'reject')
          renderGuards(output, await rejectionChecks(engine, url))
        else output.textContent = await verify(engine, url, fields)
      } catch (e) {
        if (id === 'reject')
          renderGuards(output, {
            checks: [
              {
                label: 'Guard checks incomplete',
                passed: false,
                detail: e.message,
              },
            ],
            invalid: ['Validation incomplete'],
          })
        else output.textContent = 'Stopped · ' + e.message
      } finally {
        el(id).disabled = false
      }
    }
}

// Chain the actual browser bridge receipts locally. No earlier peer's
// response, visitor text or review identifier is forwarded to another peer.
export async function federate(engine, parallel = false) {
  const approved = []
  for (const [network, url] of Object.entries(engine.top.network.links)) {
    const peerOrigin = new URL(url).origin
    if (!(await permitted(engine, network, peerOrigin))) continue
    approved.push({ network, url, peerOrigin })
  }
  async function collect({ network, url, peerOrigin }) {
    const receipts = []
    await verify(engine, url, {}, receipts)
    if (!receipts.length) throw Error('Missing peer receipts')
    return { network, peerOrigin, receipts }
  }
  const batches = parallel ? await Promise.all(approved.map(collect)) : []
  if (!parallel) for (const peer of approved) batches.push(await collect(peer))
  const chain = []
  let previousHash = null
  for (const { network, peerOrigin, receipts } of batches) {
    for (const receipt of receipts) {
      const entry = { network, peerOrigin, previousHash, receipt }
      const bytes = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(JSON.stringify(entry)),
      )
      previousHash = Array.from(new Uint8Array(bytes), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('')
      chain.push({ ...entry, receiptHash: previousHash })
    }
  }
  return chain
}
