import { names } from './labels.js'
import { LoadingScreen } from './LoadingScreen'
import { Badge } from './components/ui/badge'
import { Glyph } from './Icons'
import React, { useState, useEffect } from 'react'
import Scene from './Scene.jsx'
import { toolCount } from './Drift.jsx'
import StageMap from './StageMap.jsx'

export const stack = (runtime) =>
  ({ php: 'PHP', python: 'Python', node: 'Node.js' })[runtime] || runtime
export const workspace = (app) => 'http://127.0.0.1:' + app.port + '/'
export function useEvidence(path, digest, revision) {
  const [result, set] = useState()
  useEffect(() => {
    const controller = new AbortController()
    fetch(path, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const data = await r.json()
        if (digest && (data.governance || data.readiness)?.digest !== digest)
          throw Error()
        set(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) set(null)
      })
    return () => controller.abort()
  }, [path, digest, revision])
  return result
}
const percent = (n) => (n == null ? '—' : n.toFixed(1) + '%')
const tasks = (t) => (t ? t.verified + ' / ' + t.attempted : '—')
export function upliftLabel(row) {
  return !row
    ? '—'
    : row.after == null
      ? row.before + ' · private'
      : row.before + ' current · ' + row.after + ' projected'
}
function Impact({ apps, t }) {
  const [volume, runs] = useState(50000),
    [rate, price] = useState(65)
  const mean = (k) =>
    apps.reduce((sum, a) => sum + a.scenario[k], 0) / apps.length
  if (!apps.length || apps.some((a) => !a.scenario?.verified))
    return <p>Scenario unavailable</p>
  // Same four-byte proxy as server/benchmarks.mjs, one average enabled workflow per run.
  const raw = apps.reduce((sum, a) => sum + (a.bytes?.raw ?? 0), 0)
  const saved =
    ((raw / t.activeEnabled) * (t.payloadReductionPct / 100) * volume) / 4
  const delta = mean('manualMs') - mean('agentMs')
  return (
    <section className="impact split">
      <div>
        <h2>Speed</h2>
        <small>Measured on test data</small>
        {[
          ['Person', mean('manualMs')],
          ['AI', mean('agentMs')],
        ].map(([k, v]) => (
          <div key={k}>
            <div className="spread">
              {k}
              <b>{v.toFixed(1)} ms</b>
            </div>
            <div className="track">
              <i
                style={{
                  width:
                    (v / Math.max(mean('manualMs'), mean('agentMs'))) * 100 +
                    '%',
                }}
              />
            </div>
          </div>
        ))}
        <p>
          {t.stepsEliminated} fewer steps · {t.manualSteps} to {t.agentSteps}
        </p>
      </div>
      <div>
        <h2>Potential savings</h2>
        <small>An estimate. Counts screen time only, not checking or AI costs.</small>
        {[
          ['Jobs per month', volume, runs, 500000, 1000],
          ['Hourly staff cost', rate, price, 250, 1],
        ].map(([k, v, set, max, step]) => (
          <label key={k}>
            <span className="spread">
              {k}
              <b>
                {step === 1 ? '$' : ''}
                {v.toLocaleString()}
              </b>
            </span>
            <input
              type="range"
              min={step}
              max={max}
              step={step}
              value={v}
              onChange={(e) => set(+e.target.value)}
            />
          </label>
        ))}
        <p>
          Estimated monthly staff-time saving ·{' '}
          <b>
            {((delta * volume * rate) / 3600000).toLocaleString('en-US', {
              style: 'currency',
              currency: 'USD',
            })}
          </b>
        </p>
      </div>
      {t.payloadReductionPct != null && t.activeEnabled > 0 && (
        <footer>
          <strong>Estimated monthly token saving</strong>
          <b>{Math.round(saved).toLocaleString()} fewer tokens / month</b>
          <details>
            <summary>Calculation</summary>Equal weighting across {apps.length}{' '}
            verified scenarios. Measured {percent(t.payloadReductionPct)} byte
            reduction · 4 bytes per token · one average enabled workflow per
            task
          </details>
          {t.costPerVerifiedTaskUsd != null && (
            <span>
              Measured ${t.costPerVerifiedTaskUsd.toFixed(4)} / verified task
            </span>
          )}
        </footer>
      )}
    </section>
  )
}
export default function Portfolio({ catalog, data, choose }) {
  const drift = useEvidence('/api/drift'),
    network = useEvidence('/api/federation'),
    protocols = useEvidence('/api/protocols')
  if (data === undefined) return <LoadingScreen title="Loading applications" />
  if (!data)
    return (
      <p role="status">
        {data === null ? 'Portfolio unavailable.' : 'Loading portfolio…'}
      </p>
    )
  const { apps, totals: t } = data
  const sum = (k) => apps.reduce((n, a) => n + (a.active?.[k] ?? 0), 0)
  const restored = (d) =>
    d.repairedPassed + '/' + toolCount(d.stages.repaired)
  const openApp = (title) => {
    const app = catalog.find((c) => c.title === title)
    if (app) location.href = workspace(app) + '#Release'
  }
  return (
    <div className="portfolio">
      <Scene
        id="overviewVerdict"
        question="Which jobs in your apps can AI help with?"
        verdict={
          <>
            AI can help with{' '}
            <span className="keep">
              <em>{t.activeEnabled}</em> of {t.activeTotal}
            </span>{' '}
            jobs.{' '}
            <span className="quiet">
              {t.activeTotal - t.activeEnabled} stay with people.
            </span>
          </>
        }
        note={
          'We tried it on ' +
          apps.length +
          ' apps with test data: ' +
          t.verified +
          ' of ' +
          t.attempted +
          ' trial runs worked. Real-world use is not measured yet.'
        }
        beats={[
          {
            kind: 'platform',
            text:
              data.safety.passed === data.safety.total
                ? 'All ' +
                  data.safety.total +
                  ' safety tests passed. In testing, the AI never pressed submit and never changed the data.'
                : data.safety.passed +
                  ' of ' +
                  data.safety.total +
                  ' safety tests passed. See Safety tests for what failed.',
          },
          {
            kind: 'tilt',
            text:
              'Up from ' +
              t.baselineEnabled +
              ' of ' +
              t.baselineTotal +
              ' jobs in the last version of the two apps we had before.',
          },
          {
            kind: 'resolution',
            text:
              'Start a pilot with the ' +
              sum('read') +
              ' jobs where the AI only reads. In the other ' +
              sum('draft') +
              ', a person still presses submit.',
          },
        ]}
        art={<StageMap apps={apps} onPick={openApp} />}
      />
      <section className="axes">
        {[
          [
            'AI-assisted jobs',
            t.activeEnabled + '/' + t.activeTotal,
            apps.length +
              ' apps · ' +
              (t.activeTotal - t.activeEnabled) +
              ' stay with people',
          ],
          [
            'Safety tests passed',
            data.safety.passed + '/' + data.safety.total,
            'Trick and permission tests',
          ],
          [
            'Reading reduction',
            percent(t.payloadReductionPct),
            'Short answers instead of whole pages',
          ],
          [
            'Repair time',
            drift ? drift.mttrSeconds.toFixed(2) + ' s' : '—',
            drift ? drift.app + ' · ' + restored(drift) + ' restored' : '—',
          ],
        ].map(([k, v, n]) => (
          <div key={k}>
            {k}
            <b>{v}</b>
            <small>{n}</small>
          </div>
        ))}
      </section>
      <section className="fleet" id="fleet">
        <h2>Your apps</h2>
        <table aria-label="Your apps">
          <thead>
            <tr>
              {[
                'App',
                'Language',
                'AI-assisted jobs',
                'Successful trial runs',
                'Reading reduction',
                'AI search score',
                'Last version',
              ].map((s) => (
                <th
                  key={s}
                  className={
                    [
                      'AI-assisted jobs',
                      'Successful trial runs',
                      'Reading reduction',
                    ].includes(
                      s,
                    )
                      ? 'col-num'
                      : s === 'Readiness'
                        ? 'col-badge'
                        : 'col-text'
                  }
                >
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {apps.map((a) => {
              const app = catalog.find((c) => c.revision === a.revision)
              return (
                <tr key={a.revision}>
                  <th scope="row" className="col-text">
                    <Glyph name={a.title} />
                    {app ? (
                      <a href={workspace(app) + '#Release'}>{a.title}</a>
                    ) : (
                      a.title
                    )}
                  </th>
                  <td className="col-text">{stack(a.runtime)}</td>
                  <td className="col-num">
                    <div className="meter">
                      {a.active.enabled} / {a.active.total}
                      <div className="coverageBar" aria-hidden="true">
                        {['read', 'draft', 'manual'].map(
                          (k) =>
                            a.active[k] > 0 && (
                              <span
                                key={k}
                                className={'segment ' + k}
                                style={{ flexGrow: a.active[k] }}
                              />
                            ),
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="col-num">{tasks(a.trials)}</td>
                  <td className="col-num">{percent(a.payloadReductionPct)}</td>
                  <td className="col-badge">
                    <Badge className="score">
                      {upliftLabel(
                        data.uplift.find((u) => u.digest === a.digest),
                      )}
                    </Badge>
                  </td>
                  <td className="col-text">
                    {a.rollbackReady ? 'Verified' : 'Unavailable'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
      <Impact apps={apps} t={t} />
      <section className="operations box">
        <h2>Evidence sources</h2>
        <div>
          {[
            [
              'Federation',
              network &&
                network.peers.length +
                  ' independent checkers sent back ' +
                  network.benchmark.parallel.chainLength +
                  ' checked answers',
            ],
            [
              'Drift',
              drift &&
                drift.app +
                  ' broke and was fixed in ' +
                  drift.mttrSeconds.toFixed(2) +
                  ' s',
            ],
            [
              'Security',
              data.safety.passed +
                ' of ' +
                data.safety.total +
                ' trick and permission tests passed',
            ],
            [
              'Protocols',
              protocols &&
                'Works with ' +
                  Object.keys(protocols).filter((k) => k !== 'configs').length +
                  ' open standards, including MCP',
            ],
          ].map(([page, metric]) => (
            <button key={page} onClick={() => choose(page)}>
              <strong>
                <Glyph name={page} />
                {names[page]}
              </strong>
              <small>{metric || '—'}</small>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
