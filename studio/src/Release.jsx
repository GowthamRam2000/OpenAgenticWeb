import Scene from './Scene.jsx'
import StageMap from './StageMap.jsx'
import { Provenance, ReleaseProofs } from './ProofSeal.jsx'
import { useEvidence } from './Portfolio.jsx'
import { Glyph, accessLabels as groups } from './Icons.jsx'
import React, { useState, useEffect } from 'react'
import { Badge } from './components/ui/badge'

export function Source({ state, c }) {
  const [preview, set] = useState(null)
  async function show() {
    if (preview) {
      set(null)
      return
    }
    set('Loading source…')
    try {
      const r = await fetch(
        '/api/source/' + state.id + '/' + state.capabilities.indexOf(c),
      )
      if (!r.ok) throw Error()
      set(await r.json())
    } catch {
      set('Source unavailable. Refresh to retry.')
    }
  }
  return (
    <div className="sourceBox">
      <button
        aria-expanded={!!preview}
        disabled={preview === 'Loading source…'}
        onClick={show}
      >
        {preview ? 'Hide source' : 'Open source'}
      </button>
      {typeof preview === 'string' ? (
        <p role="status">{preview}</p>
      ) : (
        preview && (
          <>
            <div className="spread">
              <code>{c.source}</code>
              <a
                target="_blank"
                rel="noreferrer"
                href={
                  state.repository +
                  '/blob/' +
                  state.revision +
                  '/' +
                  preview.file +
                  '#L' +
                  preview.line
                }
              >
                Open on GitHub
              </a>
            </div>
            <pre aria-label="Original source" role="region" tabIndex={0}>
              {preview.lines.map((line, i) => (
                <span
                  key={i}
                  className={
                    i + preview.start === preview.line ? 'highlight' : ''
                  }
                >
                  {String(i + preview.start).padStart(4)} {line}
                </span>
              ))}
            </pre>
          </>
        )
      )}
    </div>
  )
}

export default function Release({ state: s, choose, run, blocked }) {
  const report = useEvidence(
    '/api/benchmarks',
    s.pending ? undefined : s.digest,
  )
  const g = report?.governance
  const [target, setTarget] = useState(null)
  const { metrics: m, usage: u } = s
  const [selected, select] = useState(null)
  const [results, set] = useState()
  useEffect(() => {
    if (s.pending) return
    const cancel = new AbortController()
    fetch('/api/outcomes/30', { signal: cancel.signal })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const data = await r.json()
        if (data.digest !== s.digest) throw Error()
        set(data)
      })
      .catch(() => {
        if (!cancel.signal.aborted) set(null)
      })
    return () => cancel.abort()
  }, [s.digest, s.pending, s.stage])
  const count = (k) => s.capabilities.filter((c) => c.effect === k).length
  const enabled = count('read') + count('draft')
  const rows = s.capabilities.filter((c) =>
    selected ? c.effect === selected : c.effect !== 'manual',
  )
  const verified = rows.filter((c) =>
    results?.workflows.some(
      (w) => w.name === c.name && w.goals > 0 && w.verified === w.goals,
    ),
  ).length
  const a = results?.agent
  const issues = s.discovery?.checks.filter((c) => !c.pass)
  const manual = count('manual')
  return (
    <div className="releasePage">
      <Scene
        id="releaseVerdict"
        question={'Can ' + s.title + ' go into the pilot?'}
        verdict={
          <>
            Agents can help with{' '}
            <span className="keep">
              <em>{enabled}</em> of {s.capabilities.length}
            </span>{' '}
            {s.title} workflows.{' '}
            {manual > 0 && (
              <span className="quiet">
                <span className="keep">
                  {manual} {manual === 1 ? 'stays' : 'stay'}
                </span>{' '}
                with people.
              </span>
            )}
          </>
        }
        note={
          a
            ? a.verified +
              ' of ' +
              a.goals +
              ' synthetic agent tasks verified in the last 30 days.'
            : 'Synthetic agent tasks are loading.'
        }
        beats={[
          {
            kind: 'platform',
            text:
              s.checks.length +
              ' browser checks passed against the original application.',
          },
          {
            kind: 'tilt',
            text: s.pending
              ? 'A new conversion is waiting for review. The active release is unchanged.'
              : g?.baseline
                ? 'Up from ' +
                  g.baseline.enabled +
                  '/' +
                  g.baseline.total +
                  ' in the previous release.'
                : 'First release. There is no previous version to compare.',
          },
          {
            kind: 'resolution',
            text: s.pending
              ? 'Inspect the patch, test it, then activate or discard it.'
              : 'Try a read in the preview, then download the source from the release panel.',
            action: s.pending ? (
              <button className="outline" onClick={() => choose('Changes')}>
                Review changes
              </button>
            ) : (
              <a
                className="outline"
                href={s.app}
                target="_blank"
                rel="noreferrer"
              >
                Open preview
              </a>
            ),
          },
        ]}
        art={<StageMap focus={s.title} />}
      />
      <div className="coverage">
        <div className="coverageHead">
          <h2>Workflow coverage</h2>
          <button className="plainAction" onClick={() => choose('Workflows')}>
            Workflows
          </button>
        </div>
        <div className="fraction">
          <b>{enabled}</b>
          <span>of {s.capabilities.length} workflows enabled</span>
        </div>
        {!s.pending && g && (
          <p className="delta">
            {g.baseline
              ? 'Previous ' + g.baseline.enabled + '/' + g.baseline.total
              : 'No baseline'}{' '}
            · Active {g.active.enabled}/{g.active.total}
          </p>
        )}
        <div className="coverageBar" aria-hidden="true">
          {Object.keys(groups).map(
            (k) =>
              count(k) > 0 && (
                <span
                  key={k}
                  className={'segment ' + k}
                  style={{ flexGrow: count(k) }}
                />
              ),
          )}
        </div>
        <div role="group" aria-label="Access filters" className="legend">
          {Object.entries(groups).map(([k, label]) => (
            <button
              key={k}
              aria-pressed={selected === k}
              disabled={!count(k)}
              onClick={() => select(selected === k ? null : k)}
            >
              <i className={'segment ' + k} />
              {label} <b>{count(k)}</b>
            </button>
          ))}
        </div>
        <div className="coverageHead">
          <h3>
            {selected === 'manual'
              ? 'Manual workflows'
              : selected === 'read'
                ? 'Read-only workflows'
                : selected === 'draft'
                  ? 'Drafts'
                  : 'Enabled workflows'}
          </h3>
          {!s.pending &&
            results &&
            selected !== 'manual' &&
            rows.length > 0 && (
              <strong>
                {verified}/{rows.length} verified
              </strong>
            )}
          {selected && (
            <button className="plainAction" onClick={() => select(null)}>
              Clear filters
            </button>
          )}
        </div>
        {Object.keys(groups).map((effect) => {
          const members = rows.filter((c) => c.effect === effect)
          if (!members.length) return null
          return (
            <div key={effect}>
              {!selected && (
                <h4 className="workflowGroup">
                  {effect === 'read' ? 'Read-only' : groups[effect]} (
                  {members.length})
                </h4>
              )}
              <ul className="coverageList">
                {members.map((c) => {
                  const label = groups[c.effect]
                  const w = results?.workflows.find((x) => x.name === c.name)
                  return (
                    <li key={c.name}>
                      <Glyph
                        name={c.effect}
                        aria-label={label}
                        className={'modeIcon ' + c.effect}
                        size={17}
                      />
                      <div>
                        <strong>{c.label}</strong>
                      </div>
                      {c.effect !== 'manual' &&
                        !s.pending &&
                        results &&
                        (w?.goals && w.verified === w.goals ? (
                          w.goals !== 1 && <small>{w.goals} goals</small>
                        ) : (
                          <Badge variant={w?.goals ? 'failed' : 'notTested'}>
                            {!w?.goals
                              ? 'No trials'
                              : w.verified + ' of ' + w.goals + ' verified'}
                          </Badge>
                        ))}
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
        {!rows.length && <p>No enabled workflows.</p>}
      </div>
      <aside className="summarySide">
        <div className="trialSummary">
          <div className="coverageHead">
            <h2>{s.pending ? 'Proposed release' : 'Agent trials'}</h2>
            <button
              className="plainAction"
              onClick={() => choose(s.pending ? 'Changes' : 'Outcomes')}
            >
              {s.pending ? 'Changes' : 'Outcomes'}
            </button>
          </div>
          {s.pending ? (
            <p>Activation requires verification.</p>
          ) : results === null ? (
            <p role="alert">Results unavailable.</p>
          ) : !a ? (
            <p role="status">Loading trial results…</p>
          ) : a.goals ? (
            <>
              <div className="fraction">
                <b>
                  {a.verified} <span>/ {a.goals}</span>
                </b>
                tasks verified
              </div>
              <p>Sample data · Last 30 days</p>
              <dl>
                <div>
                  <dt>Median duration</dt>
                  <dd>{(a.median / 1000).toFixed(1)} s</dd>
                </div>
                <div>
                  <dt>Tool calls</dt>
                  <dd>{a.calls}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p>No agent trials in the last 30 days.</p>
          )}
        </div>
        <div className="releaseSummary">
          <h3>{s.pending ? 'Candidate checks' : 'Active release'}</h3>
          {!s.pending && (
            <div className="spread">
              Current release · {enabled}/{s.capabilities.length} · Active
            </div>
          )}
          <button onClick={() => choose('Verification')}>
            Checks{' '}
            <strong>
              {s.verified ? s.checks.length + ' passed' : 'Pending'}
            </strong>
          </button>
          <button onClick={() => choose('Readiness')}>
            Readiness{' '}
            <strong>
              {!s.verified || !issues
                ? 'Pending'
                : s.discovery.scope === 'restricted'
                  ? 'Sign-in required'
                  : s.discovery.scope !== 'anonymous'
                    ? 'Restricted'
                    : issues.length
                      ? issues.length + ' to review'
                      : 'Checked'}
            </strong>
          </button>
          {s.verified && (
            <a className="outline" href="/api/bundle" download>
              <Glyph name="archive" size={18} />
              Download source ZIP
            </a>
          )}
        </div>
        {!s.pending && g && (
          <>
            <div className="releaseSummary">
              <h3>Governance</h3>
              <dl>
                {[
                  [
                    'Role permissions',
                    g.rbac.charAt(0).toUpperCase() + g.rbac.slice(1),
                  ],
                  ['Denial tests', g.negativeCheckCount],
                  ['Records', g.zeroMutation ? 'Unchanged' : 'Unconfirmed'],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="releaseSummary">
              <h3>Release history</h3>
              {s.history.map((v) => (
                <div className="version" key={v.digest}>
                  <span>
                    {v.active ? 'Current release' : 'Previous release'}
                  </span>
                  <span>
                    {v.after.enabled}/{v.after.total}
                  </span>
                  {v.active ? (
                    <strong>Active</strong>
                  ) : (
                    <button
                      disabled={blocked}
                      onClick={() => setTarget(v.digest)}
                    >
                      Roll back
                    </button>
                  )}
                </div>
              ))}
              {target && (
                <div className="proposal">
                  <strong>
                    Restore{' '}
                    {target === g.baselineDigest ? 'baseline' : 'previous'}{' '}
                    release?
                  </strong>
                  <p>
                    Replace the current {s.title} release with the selected
                    version.
                  </p>
                  <details>
                    <summary>Technical provenance</summary>
                    <Provenance digest={target} label="Previous release" />
                  </details>
                  <div className="actions">
                    <button onClick={() => setTarget(null)}>Dismiss</button>
                    <button
                      className="primary"
                      disabled={blocked}
                      onClick={() => {
                        setTarget(null)
                        run('releases/rollback', target)
                      }}
                    >
                      Approve
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
        {report === null && <p role="alert">Governance unavailable.</p>}
      </aside>
      <div className="releaseDocs overview">
        <details>
          <summary>Technical provenance</summary>
          <ReleaseProofs state={s} />
        </details>
        <details>
          <summary>Conversion metrics</summary>
          <p>
            {s.seconds} s · {m.total_tokens?.toLocaleString()} tokens ·{' '}
            {m.requests} requests · {m.throttles} throttled ·{' '}
            {m.backoff_seconds} s waiting within conversion time
          </p>
          <p>
            {u.input_tokens.toLocaleString()} input tokens (
            {u.cached_input_tokens.toLocaleString()} cached) ·{' '}
            {u.output_tokens.toLocaleString()} output tokens
          </p>
          {s.verificationSeconds != null && (
            <p>Verification took {s.verificationSeconds} s.</p>
          )}
        </details>
        <details>
          <summary>Release files</summary>
          <p>
            <code>studio/{s.folder}/</code> · ZIP excludes session data.
          </p>
          <p>
            Commit <code>{s.revision}</code>
          </p>
          <a href="/api/patch" download>
            Download patch
          </a>{' '}
          {s.verified && (
            <a href="/api/report" download>
              Download verification report
            </a>
          )}
        </details>
        <details>
          <summary>Repository setup</summary>
          <p>
            <code>
              cd studio &amp;&amp; ../.venv/bin/python conversion/onboard.py
              sources/NAME
            </code>{' '}
            Executes repository code. Charges apply. Restart required.
          </p>
        </details>
      </div>
    </div>
  )
}
