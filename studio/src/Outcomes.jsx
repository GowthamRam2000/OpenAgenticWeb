import { useEvidence } from './Portfolio.jsx'
import Scene from './Scene.jsx'
import React, { useEffect, useRef, useState } from 'react'
import { Glyph } from './Icons'
import { Play } from 'lucide-react'
const seconds = (ms) => (ms == null ? '—' : (ms / 1000).toFixed(1) + ' s')
const ratio = (v, n) => (n ? v + ' / ' + n : '—')
const timing = (ms) => (ms == null ? '—' : ms.toFixed(2) + ' ms')
const stamp = (at) =>
  new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
function Stats({ items }) {
  return (
    <dl className="stats">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
export default function Outcomes({ state, blocked, run }) {
  const [days, period] = useState('30'),
    [data, set] = useState(),
    [error, fail] = useState(false),
    [preview, show] = useState(false)
  const report = useEvidence(
    '/api/benchmarks',
    state.pending ? undefined : state.digest,
  )
  const [focus, highlight] = useState(null)
  const bytes = report?.bytes,
    scenario = report?.benchmarks?.scenario,
    cost = report?.governance.trials?.costPerVerifiedTaskUsd
  const confirm = useRef()
  const path = '/api/outcomes/' + days
  useEffect(() => {
    let active = true,
      timer
    async function refresh() {
      try {
        const response = await fetch(path)
        if (!response.ok) throw Error()
        const payload = await response.json()
        if (active) {
          set(payload)
          fail(false)
        }
      } catch {
        if (active) fail(true)
      } finally {
        if (active) timer = setTimeout(refresh, 5000)
      }
    }
    refresh()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [path, state.stage])
  if (error)
    return (
      <div className="content" role="alert">
        Outcomes unavailable. Retrying…
      </div>
    )
  if (!data || String(data.days) !== days)
    return (
      <div className="content" role="status">
        Loading outcomes…
      </div>
    )
  const a = preview ? data.preview : data.agent
  const recent = data.events
    .filter((e) => e.kind === (preview ? 'preview' : 'goal'))
    .slice(0, 10)
  const reduction =
    bytes && bytes.structured > 0 ? bytes.raw / bytes.structured : null
  return (
    <div className="content overview outcomes">
      <Scene
        embedded
        id="outcomesVerdict"
        question="Did the agent actually do the work?"
        verdict={
          preview ? (
            <>
              <em>{a.ok}</em> of {a.calls} preview tool calls succeeded.{' '}
              <span className="quiet">{a.declined} declined.</span>
            </>
          ) : (
            <>
              The agent finished <em>{a.verified}</em> of {a.goals} synthetic
              tasks.{' '}
              <span className="quiet">Median {seconds(a.median)}.</span>
            </>
          )
        }
        note={
          preview
            ? 'Calls made by people using the preview in this period.'
            : 'Synthetic records in a disposable copy of the application. Production results are unmeasured.'
        }
        beats={[
          {
            kind: 'platform',
            text: 'Each task is checked against what the original page shows, not against what the agent says.',
          },
          !preview &&
            reduction && {
              kind: 'tilt',
              text:
                'The agent read ' +
                bytes.structured.toLocaleString() +
                ' bytes instead of ' +
                bytes.raw.toLocaleString() +
                ' of HTML, ' +
                reduction.toFixed(1) +
                '× less.',
            },
          {
            kind: 'resolution',
            text: preview
              ? 'Export the JSON if you need the call log for review.'
              : 'Run a new trial after any change, or export the JSON for review.',
          },
        ]}
      />
      <div className="spread">
        <div className="filters" role="group" aria-label="Activity source">
          <button aria-pressed={!preview} onClick={() => show(false)}>
            Agent trials
          </button>
          <button aria-pressed={preview} onClick={() => show(true)}>
            Preview activity
          </button>
        </div>
        <div className="outActions">
          <select
            aria-label="Reporting period"
            value={days}
            onChange={(e) => period(e.target.value)}
          >
            <option value="1">Last 24 hours</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
          </select>
          <a
            className="outline"
            href={path + '/download'}
            download
            aria-label="Export JSON"
            title="Export JSON"
          >
            <Glyph name="archive" size={16} /> Export JSON
          </a>
          {!preview && (
            <button
              className="outline"
              disabled={
                blocked ||
                state.pending ||
                !state.verified ||
                data.digest !== state.digest
              }
              onClick={() => confirm.current.showModal()}
            >
              <Play size={14} />
              Review trial
            </button>
          )}
        </div>
      </div>
      {state.pending && <p>Trials require an active release.</p>}
      <Stats
        items={
          preview
            ? [
                ['Tool calls', a.calls],
                ['Successful calls', a.ok],
                ['Declined calls', a.declined],
                ['P95 duration', timing(a.p95)],
              ]
            : [
                ['Verified tasks', ratio(a.verified, a.goals)],
                ['Median duration', seconds(a.median)],
                [
                  'Enabled workflows',
                  state.pending
                    ? data.workflows.length
                    : ratio(data.workflows.length, state.capabilities.length),
                ],
                ['Trials', a.trials],
              ]
        }
      />
      {!preview &&
        !state.pending &&
        (bytes && scenario ? (
          <>
            <div className="spread">
              <h2>Data reduction</h2>
              <small>
                {focus?.name ?? 'HTML and WebMCP catalog + response'}
              </small>
            </div>
            <div className="volume">
              {[
                ['Raw HTML', focus?.rawHtmlBytes ?? bytes.raw],
                [
                  'WebMCP',
                  focus
                    ? focus.webmcpCatalogBytes + focus.webmcpResponseBytes
                    : bytes.structured,
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <span>
                    {value.toLocaleString()} B · {label}
                  </span>
                  <svg
                    viewBox="0 0 1000 16"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <rect
                      width={
                        (1000 * value) / (focus?.rawHtmlBytes ?? bytes.raw)
                      }
                      height="16"
                    />
                  </svg>
                </div>
              ))}
            </div>
            <Stats
              items={[
                ['HTML bytes', bytes.raw.toLocaleString()],
                ['WebMCP bytes', bytes.structured.toLocaleString()],
                [
                  'Compression',
                  (bytes.raw / bytes.structured).toFixed(1) + '×',
                ],
                ['Task cost', cost == null ? '—' : '$' + cost.toFixed(4)],
              ]}
            />
            <div className="xray">
              {report.benchmarks.capabilities.map((c) => {
                const total = c.webmcpCatalogBytes + c.webmcpResponseBytes
                return (
                  <div
                    key={c.name}
                    tabIndex={0}
                    onFocus={() => highlight(c)}
                    onBlur={() => highlight(null)}
                    onMouseEnter={() => highlight(c)}
                    onMouseLeave={() => highlight(null)}
                  >
                    <span>
                      {state.capabilities.find((a) => a.name === c.name)
                        ?.label || c.name}
                    </span>
                    <div className="track">
                      <i
                        style={{ width: (100 * total) / c.rawHtmlBytes + '%' }}
                      />
                    </div>
                    <code className="col-num">
                      {c.rawHtmlBytes.toLocaleString()} to{' '}
                      {total.toLocaleString()}
                    </code>
                  </div>
                )
              })}
            </div>
            <h2>Scenario steps</h2>
            <small>
              Synthetic data. Browser time only. Excludes review and model
              processing.
            </small>
            <details>
              <summary>Method</summary>For one task at $65 per hour, estimated
              time value is the browser time difference multiplied by the hourly
              rate. Estimated token reduction uses 4 bytes per token across
              enabled workflows.
            </details>
            <Stats
              items={[
                [
                  'Estimated time value',
                  '$' +
                    (
                      ((scenario.manualMs - scenario.agentMs) * 65) /
                      3600000
                    ).toFixed(4),
                ],
                [
                  'Estimated token reduction',
                  Math.round(
                    (bytes.raw - bytes.structured) /
                      (4 * report.benchmarks.capabilities.length),
                  ).toLocaleString(),
                ],
              ]}
            />
            <Stats
              items={[
                ['Manual', scenario.manualSteps],
                ['WebMCP', scenario.agentSteps],
                ['Steps saved', scenario.stepsEliminated],
                [
                  'Records',
                  scenario.unchangedState && report.governance.zeroMutation
                    ? 'Unchanged'
                    : 'Unconfirmed',
                ],
              ]}
            />
          </>
        ) : (
          report !== undefined && <p>Benchmarks unavailable.</p>
        ))}
      {!preview && !state.pending && (
        <details className="gap">
          <summary>
            Manual workflows (
            {state.capabilities.length - data.workflows.length})
          </summary>
          <ul>
            {state.capabilities
              .filter((c) => c.effect === 'manual')
              .map((c) => (
                <li key={c.name}>{c.label}</li>
              ))}
          </ul>
        </details>
      )}
      <h2>{preview ? 'Preview activity' : 'Workflow outcomes'}</h2>
      <p>
        {preview
          ? 'Tool calls alone cannot confirm task completion.'
          : 'Sample data only. Drafts remain unsubmitted.'}
      </p>
      {!a.calls && !a.goals && (
        <p role="status">
          {preview
            ? 'No tool calls recorded.'
            : 'No tasks recorded for this period.'}
        </p>
      )}
      {data.workflows.map((w) => {
        const row = preview ? w.preview : w
        const count = preview ? row.calls : row.goals,
          ok = preview ? row.ok : row.verified
        return (
          <div className="outRow" key={w.label}>
            <div>
              <strong>{w.label}</strong>
              <small>
                {preview
                  ? row.declined + ' declined'
                  : w.effect === 'draft'
                    ? row.verified +
                      (row.verified === 1
                        ? ' draft prepared'
                        : ' drafts prepared')
                    : row.units != null
                      ? row.units +
                        (row.units === 1
                          ? ' result matched'
                          : ' results matched')
                      : 'No results yet'}
              </small>
            </div>
            <div className="track" aria-hidden="true">
              <div style={{ width: (count ? (100 * ok) / count : 0) + '%' }} />
            </div>
            <div className="col-num">
              {ratio(ok, count)}
              <small>{preview ? 'Succeeded' : 'Verified'}</small>
            </div>
            <div className="col-num">
              {preview ? timing(row.p95) : seconds(row.median)}
              <small>{preview ? 'P95 duration' : 'Median duration'}</small>
            </div>
          </div>
        )
      })}
      {recent.length > 0 && (
        <>
          <h2 className="activity">Recent {preview ? 'calls' : 'tasks'}</h2>
          {recent.map((e, i) => (
            <div className="outRow recent" key={e.at + '-' + i}>
              <div>
                {e.label}
                <small>{stamp(e.at)}</small>
              </div>
              <span
                className={
                  ['verified', 'succeeded'].includes(e.status) ? 'passed' : ''
                }
              >
                {e.reason || e.status}
              </span>
              <span className="col-num">
                {preview ? timing(e.ms) : seconds(e.ms)}
              </span>
            </div>
          ))}
        </>
      )}
      <details>
        <summary>Measurement limits</summary>
        <p>Duration excludes setup and sign-in. Records may repeat.</p>
        <p>Exports exclude inputs, responses and credentials.</p>
      </details>
      <dialog ref={confirm} aria-labelledby="trial-heading">
        <h2 id="trial-heading">Agent trial</h2>
        <p>Trials send sample results externally. Charges apply.</p>
        <div className="actions">
          <button className="outline" onClick={() => confirm.current.close()}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={blocked}
            onClick={() => {
              confirm.current.close()
              run('trial')
            }}
          >
            Start trial
          </button>
        </div>
      </dialog>
    </div>
  )
}
