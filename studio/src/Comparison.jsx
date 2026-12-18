import React from 'react'
// The server reports access in its own words; show the product's words.
const plain = {
  'Read only': 'Reading',
  Draft: 'Form filling',
  Manual: 'People only',
  'Not listed': 'Not offered',
}
const say = (v) => plain[v] ?? v
export default function Comparison({ state }) {
  const c = state.comparison
  if (!c) return null
  const n = c.differences.length
  const title = state.pending
    ? 'Version comparison'
    : 'Changes since last time'
  return (
    <div className="comparison">
      <h3>{title}</h3>
      <small>
        {new Date(c.at).toLocaleString()} ·{' '}
        {c.patchChanged ? 'Code changed' : 'Same code'}
      </small>
      {!c.complete && (
        <p>Run the tests to finish this comparison.</p>
      )}
      {n === 0 ? (
        <p>
          {c.complete
            ? 'Nothing changed.'
            : 'What the AI may do has not changed.'}
        </p>
      ) : (
        <ul>
          <li className="compareHeader" aria-hidden="true">
            <span>Job</span>
            <span>Before</span>
            <span>Now</span>
          </li>
          {c.differences.map((d, i) => (
            <li key={i}>
              <strong>{d.label}</strong>
              <span>
                <span className="sr">Previously </span>
                {say(d.before)}
              </span>
              <span className={d.attention ? 'flag' : ''}>
                <span className="sr">Now </span>
                {say(d.after)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
