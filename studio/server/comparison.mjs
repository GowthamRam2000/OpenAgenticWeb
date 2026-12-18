// Keep the previous verification small and independent of source text, timing
// fluctuations, runtime databases and model trial records.
export function snapshotReview(s) {
  if (!s?.verified) return null
  return {
    verified: s.verified,
    digest: s.digest,
    revision: s.revision,
    workflows: s.capabilities.map(({ name, label, effect, access }) => ({
      name,
      label,
      effect,
      access,
      verified: !!s.evidence?.[name],
    })),
    checks: s.checks || [],
    handoffs: (s.journeys || []).map(({ label, status }) => ({
      label,
      status,
    })),
    scope: s.discovery?.scope,
    signals: (s.discovery?.checks || []).map(({ label, pass }) => ({
      label,
      pass,
    })),
  }
}
const modes = { read: 'Read only', draft: 'Draft', manual: 'Manual' }
export function compareReviews(base, state) {
  if (!base || base.revision !== state.revision) return null
  const now = snapshotReview(state)
  const differences = []
  function change(label, before, after, attention = false) {
    differences.push({ label, before, after, attention })
  }
  const old = new Map(base.workflows.map((w) => [w.name, w]))
  for (const item of state.capabilities) {
    const prior = old.get(item.name)
    old.delete(item.name)
    if (!prior)
      change(
        item.label,
        'Not listed',
        modes[item.effect],
        item.effect !== 'manual',
      )
    else {
      if (prior.effect !== item.effect)
        change(item.label, modes[prior.effect], modes[item.effect], true)
      if (prior.access !== item.access)
        change(item.label + ' · Audience', prior.access, item.access, true)
      if (
        now &&
        prior.verified &&
        item.effect !== 'manual' &&
        !state.evidence?.[item.name]
      )
        change(item.label + ' · Evidence', 'Verified', 'Missing', true)
    }
  }
  for (const item of old.values())
    change(item.label, modes[item.effect], 'Removed', item.effect !== 'manual')
  if (now) {
    for (const label of base.checks)
      if (!now.checks.includes(label))
        change(label, 'Passed', 'No current result', true)
    for (const label of now.checks)
      if (!base.checks.includes(label)) change(label, 'Not checked', 'Passed')
    for (const h of base.handoffs) {
      const current = now.handoffs.find((x) => x.label === h.label)
      if (current?.status !== h.status)
        change(
          h.label + ' · Handoff',
          h.status,
          current?.status ?? 'Missing',
          h.status === 'verified' || current?.status !== 'verified',
        )
    }
    for (const h of now.handoffs)
      if (!base.handoffs.some((x) => x.label === h.label))
        change(
          h.label + ' · Handoff',
          'Not checked',
          h.status,
          h.status !== 'verified',
        )
    if (base.scope !== now.scope)
      change(
        'Anonymous access',
        base.scope || 'Unknown',
        now.scope || 'Unknown',
        true,
      )
    for (const signal of base.signals) {
      const next = now.signals.find((x) => x.label === signal.label)
      if (signal.pass !== next?.pass)
        change(
          signal.label,
          signal.pass ? 'Present' : 'Review',
          next ? (next.pass ? 'Present' : 'Review') : 'Not checked',
          !next?.pass,
        )
    }
    for (const signal of now.signals)
      if (!base.signals.some((x) => x.label === signal.label))
        change(
          signal.label,
          'Not checked',
          signal.pass ? 'Present' : 'Review',
          !signal.pass,
        )
  }
  return {
    at: base.verified,
    complete: !!now,
    patchChanged: base.digest !== state.digest,
    differences,
    attention: differences.filter((x) => x.attention).length,
  }
}
