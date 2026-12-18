// Replay saved evidence locally. The clock is deliberately slowed for inspection.
export function telemetry(svg, play, status, ms, receipts) {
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
  let timer
  function finish() {
    clearTimeout(timer)
    svg.dataset.phase = 'done'
    status.textContent = receipts + ' verified receipts · ' + ms + ' ms'
    play.disabled = false
  }
  function start() {
    if (motion.matches) return finish()
    play.disabled = true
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
