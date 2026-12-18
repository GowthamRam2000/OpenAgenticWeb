import React from 'react'
export default function Comparison({ state }) {
  const c = state.comparison
  if (!c) return null
  const n = c.differences.length
  const title = state.pending
    ? 'Release comparison'
    : 'Check comparison'
  return (
    <div className="comparison">
      <h3>{title}</h3>
      <small>
        {new Date(c.at).toLocaleString()} ·{' '}
        {c.patchChanged ? 'Patch changed' : 'Same patch'}
      </small>
      {!c.complete && (
        <p>Comparison requires verification.</p>
      )}
      {n === 0 ? (
        <p>
          {c.complete
            ? 'No changes detected.'
            : 'Workflow access unchanged.'}
        </p>
      ) : (
        <ul>
          <li className="compareHeader" aria-hidden="true">
            <span>Item</span>
            <span>Previous</span>
            <span>Current</span>
          </li>
          {c.differences.map((d, i) => (
            <li key={i}>
              <strong>{d.label}</strong>
              <span>
                <span className="sr">Previously </span>
                {d.before}
              </span>
              <span className={d.attention ? 'flag' : ''}>
                <span className="sr">Now </span>
                {d.after}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
