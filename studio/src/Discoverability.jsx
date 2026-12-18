import Scene from './Scene.jsx'
import { LoadingScreen } from './LoadingScreen'
import React, { useState } from 'react'
import { zipSync, strToU8 } from 'fflate'
import { review } from './readiness.js'
import { useEvidence } from './Portfolio.jsx'

function Report({ data, uplift }) {
  const { readiness: r, remediation } = data
  const [file, select] = useState(Object.keys(remediation)[0])
  const [packed, toggle] = useState(false)
  const preview = packed ? uplift?.after : null
  const current = uplift?.before ?? r
  const audit = preview ?? current
  const { score } = current
  const added = preview?.checks.filter(
    (c) => c.pass && !uplift.before.checks.find((b) => b.id === c.id)?.pass,
  ).length
  const core = [
    'llms.txt',
    'robots-ai-stanza.txt',
    'schema-jsonld.html',
    'agent-manifest.starter.json',
    'agent-card.starter.json',
    'remediation-checklist.md',
  ]
  function downloadCore() {
    const files = Object.fromEntries(
      core.map((name) => [name, strToU8(remediation[name])]),
    )
    const link = document.createElement('a')
    link.download = 'remediation.zip'
    link.href = URL.createObjectURL(
      new Blob([zipSync(files)], { type: 'application/zip' }),
    )
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  const protectedScope = r.scope === 'protected'
  return (
    <>
      <div className="spread">
        <h2>AgentsReady</h2>
        <small>agentsready.dev · WWAW</small>
      </div>
      <div className="gauge">
        <svg
          viewBox="0 0 120 120"
          width="118"
          role="img"
          aria-label={score + ' of 100'}
        >
          {Array.from({ length: 100 }, (_, i) => (
            <path
              key={i}
              transform={'rotate(' + 3.6 * i + ' 60 60)'}
              d="M60 4v10"
              stroke={i < score ? 'var(--action)' : 'var(--dial-track)'}
            />
          ))}
          <text x="60" y="69" textAnchor="middle">
            {score}
          </text>
        </svg>
        <div className="scorePair">
          <div>
            <h2>Current</h2>
            <strong>
              {score} / 100 · {current.band}
            </strong>
          </div>
          {preview && (
            <div role="status">
              <h3>Projected after fixes</h3>
              <strong aria-label={preview.score + ' of 100'}>
                {preview.score} / 100 · +{preview.score - score} pts
              </strong>
              <small>
                Requires applying recommended fixes · {added} newly satisfied
                checks
              </small>
            </div>
          )}
        </div>
        {uplift?.after && (
          <div
            className="segments"
            role="group"
            aria-label="Readiness scenario"
          >
            {['Current', 'Projected'].map((label, i) => (
              <button
                key={label}
                aria-pressed={packed === Boolean(i)}
                onClick={() => toggle(Boolean(i))}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <dl className="stats">
        <div>
          <dt>Current score</dt>
          <dd>{score} / 100</dd>
        </div>
        {Object.entries(audit.sections).map(([key, s]) => (
          <div key={key}>
            <dt>
              {preview && 'Projected '}
              {key === 'universal' ? 'Basics' : 'AI standards'}
            </dt>
            <dd>
              {s.earned} / {s.max}
              {s.possible !== s.max && <small>{s.possible} applicable</small>}
            </dd>
          </div>
        ))}
        <div>
          <dt>{preview ? 'Projected rating' : 'Rating'}</dt>
          <dd>{audit.band}</dd>
        </div>
      </dl>
      {protectedScope && (
        <p className="scope">
          <strong>Private app</strong> · {r.earned}/{r.possible} of the points that apply
          points. Private records excluded.
        </p>
      )}
      <div className="spread">
        <h2>Recommended fixes</h2>
        <div className="actions">
          <button className="primary" onClick={downloadCore}>
            Fixes ZIP
          </button>
        </div>
      </div>
      <div className="files">
        <div>
          {Object.keys(remediation).map((name) => (
            <button
              key={name}
              aria-pressed={file === name}
              onClick={() => select(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <pre tabIndex={0} role="region" aria-label={file}>
          {remediation[file]}
        </pre>
      </div>
      <details>
        <summary>{preview ? 'Projected checks' : 'All checks'}</summary>
        {audit.checks.map((c) => (
          <div className="spread auditRow" key={c.id}>
            <span>{c.id.replaceAll('_', ' ')}</span>
            <span>
              {c.status} · {c.earned}/{c.points}
            </span>
          </div>
        ))}
      </details>
    </>
  )
}

export default function Discoverability({ state }) {
  const uplift = useEvidence('/api/readiness/uplift')
  const active = useEvidence(
    '/api/readiness',
    state.pending ? undefined : state.digest,
  )
  const [scan, setScan] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function audit(e) {
    e.preventDefault()
    const url = new FormData(e.currentTarget).get('url')
    setBusy(true)
    setError('')
    setScan(null)
    try {
      const response = await fetch('/api/readiness/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      if (!response.ok) throw Error()
      setScan(await response.json())
    } catch {
      setError('Audit unavailable. Public HTTPS URLs only.')
    } finally {
      setBusy(false)
    }
  }
  function brief() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([review(state).brief], { type: 'text/markdown' }),
    )
    link.download = 'readiness-' + state.revision.slice(0, 8) + '.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  const data = scan || (!state.pending && active)
  const r = data?.readiness
  const lift = !scan && uplift?.apps.find((u) => u.digest === state.digest)
  const missing = r?.checks?.filter((c) => !c.pass).length
  return (
    <div className="content overview discovery">
      {r && (
        <Scene
          embedded
          id="readinessVerdict"
          question="Can AI find and understand this app?"
          verdict={
            <>
              {scan ? 'This site' : state.title} scores <em className={r.score < 60 ? 'short' : undefined}>{r.score}</em>
              /100 today.{' '}
              {lift && (
                <span className="quiet">
                  {lift.after?.score == null
                    ? 'It is private, so there is nothing to fix in public.'
                    : lift.after.score + ' after the fixes below.'}
                </span>
              )}
            </>
          }
          note="The score is how easily AI can find and read the app. It is not a Google ranking."
          beats={[
            r.sections && {
              kind: 'platform',
              text:
                'Basics: ' +
                r.sections.universal.earned +
                ' of ' +
                r.sections.universal.possible +
                ' points. AI standards: ' +
                r.sections.protocol.earned +
                ' of ' +
                r.sections.protocol.possible +
                ' points.',
            },
            missing > 0 && {
              kind: 'tilt',
              text:
                missing +
                (missing === 1 ? ' thing is' : ' things are') +
                ' missing. Each one is listed below with how to fix it.',
            },
            {
              kind: 'resolution',
              text: 'Send the fixes to whoever runs the site, or test any other website below.',
            },
          ]}
        />
      )}
      <div className="spread audit">
        <label htmlFor="url">Website address</label>
        <form onSubmit={audit}>
          <input
            id="url"
            name="url"
            type="url"
            required
            placeholder="https://example.com"
          />
          <button className="primary" disabled={busy}>
            {busy ? 'Scoring…' : 'Score'}
          </button>
        </form>
      </div>
      {error && <p role="alert">{error}</p>}
      {scan && (
        <div className="spread">
          <strong>{scan.readiness.publicUrl}</strong>
          <button onClick={() => setScan(null)}>Reset</button>
        </div>
      )}
      {busy ? (
        <LoadingScreen title="Checking site readiness" />
      ) : data ? (
        <Report
          uplift={!scan && uplift?.apps.find((u) => u.digest === state.digest)}
          key={data.downloadUrl}
          data={data}
        />
      ) : (
        <p role="status">
          {data === undefined ? 'Loading audit…' : 'No matching release audit.'}
        </p>
      )}
      {!scan && state.discovery && state.verified && (
        <button className="plainAction" onClick={brief}>
          Summary file
        </button>
      )}
    </div>
  )
}
