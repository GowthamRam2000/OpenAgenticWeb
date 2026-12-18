import { ReleaseProofs } from './ProofSeal.jsx'
import { brand } from './generated/artwork.js'
import Scene from './Scene.jsx'
import './palette.css'
import { Glyph, accessLabels as types } from './Icons.jsx'
import Comparison from './Comparison.jsx'
import Discoverability from './Discoverability.jsx'
import React, { useState, useEffect, useRef, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Check,
  CircleCheck,
  Minus,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { LoadingScreen } from './LoadingScreen'
import './style.css'
import './release.css'
import './portfolio.css'
import './command.css'
import { slideSelection } from '../challenge/site/telemetry.js'
import '../challenge/site/telemetry.css'
import './stage.css'
import CommandPalette, { platform, tabs } from './CommandPalette'
import OnboardModal from './OnboardModal'
import Federation from './Federation'
import Drift from './Drift'
import Security from './Security'
import Protocols from './Protocols'
import Portfolio, { workspace, useEvidence } from './Portfolio.jsx'
import Outcomes from './Outcomes.jsx'
import Release, { Source } from './Release.jsx'
// Platform pages and per-application tabs are all deep-linkable by hash.
const pages = [...platform, ...tabs]
const Assistant = React.lazy(() => import('./Assistant.jsx'))
class Boundary extends React.Component {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <p role="alert">Questions unavailable</p>
    ) : (
      this.props.children
    )
  }
}

function Workflows({ state }) {
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [open, select] = useState(null)
  const initial = useEvidence('/api/policy'),
    [current, save] = useState(),
    [saving, wait] = useState(false),
    [error, fail] = useState('')
  const policy = current || initial,
    audit = useRef()
  async function update(name, tier) {
    wait(true)
    fail('')
    try {
      const r = await fetch('/api/policy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ digest: state.digest, name, tier }),
      })
      if (!r.ok) throw Error()
      save(await r.json())
    } catch {
      fail('Policy rejected. Refresh the release.')
    } finally {
      wait(false)
    }
  }
  const rows = state.capabilities.filter((c) =>
    [c.label, c.access, c.description]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  )
  const matches = (c) => filter === 'all' || c.effect === filter
  const shown = rows.filter(matches)
  const enabled = state.capabilities.filter((c) => c.effect !== 'manual')
  function verification(c) {
    if (c.effect === 'manual') return 'Manual'
    const proof = state.evidence?.[c.name]
    if (
      proof === false ||
      proof?.passed === false ||
      proof?.status === 'failed'
    )
      return 'Failed'
    return proof && state.verified && !state.pending ? 'Verified' : 'Unverified'
  }
  const tier = (k) => state.capabilities.filter((c) => c.effect === k).length
  return (
    <>
      <Scene
        embedded
        id="workflowsVerdict"
        question="How far may an agent go in each workflow?"
        verdict={
          <>
            Agents read <em>{tier('read')}</em> and draft{' '}
            <em className="draft">{tier('draft')}</em> of {state.capabilities.length}{' '}
            {state.title} workflows.{' '}
            {tier('manual') > 0 && (
              <span className="quiet">
                {tier('manual')} {tier('manual') === 1 ? 'stays' : 'stay'}{' '}
                manual.
              </span>
            )}
          </>
        }
        beats={[
          {
            kind: 'platform',
            text: 'Read tools only report what the page already shows.',
          },
          {
            kind: 'tilt',
            text: 'Draft tools fill a field and stop. A person reviews it and presses submit.',
          },
          {
            kind: 'resolution',
            text: 'Lower any ceiling with its policy switch. Every change is recorded in the policy audit.',
          },
        ]}
      />
      <div className="tools">
        <div className="filters" role="group" aria-label="Agent access">
          {['all', ...Object.keys(types)].map((k) => (
            <button
              key={k}
              aria-pressed={filter === k}
              onClick={() => setFilter(k)}
            >
              {types[k] || 'All'}{' '}
              <span>
                {rows.filter((c) => k === 'all' || c.effect === k).length}
              </span>
            </button>
          ))}
        </div>
        <label className="search">
          <Search size={17} />
          <input
            type="search"
            placeholder={state.capabilities[0]?.label}
            aria-label="Workflow search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <button className="outline" onClick={() => audit.current.showModal()}>
          Policy audit
        </button>
      </div>
      <dialog className="drawer policy" ref={audit} aria-label="Policy audit">
        <button className="outline" onClick={() => audit.current.close()}>
          Close
        </button>
        <h2>Policy audit</h2>
        {policy?.audit.length ? (
          policy.audit
            .slice()
            .reverse()
            .map((a) => (
              <pre key={a.entryHash}>
                {a.timestamp +
                  '\n' +
                  a.name +
                  ' · ' +
                  a.tier +
                  '\n' +
                  a.entryHash}
              </pre>
            ))
        ) : (
          <p>No changes</p>
        )}
      </dialog>
      {error && <p role="alert">{error}</p>}
      <p className="workflowSummary">
        <strong>
          {enabled.filter((c) => verification(c) === 'Verified').length}/
          {enabled.length} verified
        </strong>{' '}
        · {state.capabilities.length - enabled.length} manual
      </p>
      <span role="status" className="sr">
        {shown.length} workflows
      </span>
      <table aria-label="Workflow access">
        <thead>
          <tr>
            <th className="workflow col-text" scope="col">
              Workflow
            </th>
            <th className="audience col-text" scope="col">
              User access
            </th>
            <th className="ceiling col-badge" scope="col">
              Ceiling
            </th>
            <th className="policy-control col-action" scope="col">
              Policy
            </th>
            <th className="proof col-badge" scope="col">
              Verification
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((c) => {
            const label = types[c.effect],
              expanded = open === c.name,
              proof = state.evidence?.[c.name]
            const row = policy?.matrix.find((r) => r.name === c.name)
            const detail = 'detail-' + c.name
            const status = verification(c)
            return (
              <Fragment key={c.name}>
                <tr className={'data ' + (expanded ? 'selected' : '')}>
                  <th className="workflow col-text" scope="row">
                    <button
                      aria-expanded={expanded}
                      aria-controls={detail}
                      onClick={() => select(expanded ? null : c.name)}
                    >
                      {expanded ? <Minus size={16} /> : <Plus size={16} />}
                      <span>{c.label}</span>
                    </button>
                  </th>
                  <td className="audience col-text">{c.access}</td>
                  <td className="ceiling col-badge">
                    <span className={c.effect + ' badge'}>
                      <Glyph name={c.effect} size={16} />
                      {label}
                    </span>
                  </td>
                  <td className="policy-control col-action">
                    {row && row.ceiling !== 'manual' ? (
                      <div
                        role="group"
                        aria-label={c.label + ' policy'}
                        className="segments"
                      >
                        {['disabled', row.ceiling].map((t) => (
                          <button
                            key={t}
                            disabled={
                              saving || state.pending || !state.verified
                            }
                            aria-pressed={t === row.tier}
                            onClick={() => {
                              if (t !== row.tier) update(c.name, t)
                            }}
                          >
                            {t === 'disabled' ? 'Off' : types[t]}
                          </button>
                        ))}
                      </div>
                    ) : row ? (
                      'Manual'
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="proof col-badge">
                    {status === 'Verified' ? (
                      <span
                        role="img"
                        aria-label={c.label + ' verified'}
                        className="verifiedMark"
                      >
                        <CircleCheck aria-hidden="true" size={16} />
                      </span>
                    ) : (
                      <strong
                        className={status === 'Manual' ? 'manual' : 'exception'}
                      >
                        {status}
                      </strong>
                    )}
                  </td>
                </tr>
                <tr hidden={!expanded} id={detail}>
                  <td colSpan={5} className="detail">
                    <p className="compact">
                      {c.access} ·{' '}
                      {status === 'Verified' ? 'Verified on ' + proof : status}
                    </p>
                    <Source state={state} c={c} />
                  </td>
                </tr>
              </Fragment>
            )
          })}
        </tbody>
      </table>
      {!shown.length && (
        <div className="blank">
          <h2>No matches</h2>
          <button
            onClick={() => {
              setSearch('')
              setFilter('all')
            }}
          >
            Clear filters
          </button>
        </div>
      )}
    </>
  )
}
function Verification({ state, blocked, run }) {
  const records = state.journeys?.length ?? 0
  return (
    <div className="content">
      <Scene
        embedded
        id="verificationVerdict"
        question="Does the converted application behave like the original?"
        verdict={
          state.verified ? (
            <>
              Yes. <em>{state.checks.length}</em> release checks passed.
            </>
          ) : (
            <>Checks have not run for this release yet.</>
          )
        }
        note={
          state.verified
            ? 'Last run ' + new Date(state.verified).toLocaleString() + '.'
            : undefined
        }
        beats={[
          {
            kind: 'platform',
            text: 'Original and converted pages are opened side by side and compared.',
          },
          records > 0 && {
            kind: 'tilt',
            text:
              records +
              (records === 1 ? ' record check uses' : ' record checks use') +
              ' a new random record each run, so a cached answer cannot pass.',
          },
          {
            kind: 'resolution',
            text: state.verified
              ? 'Run the checks again after any change to the application.'
              : 'Run the checks before you activate this release.',
          },
        ]}
      />
      <div className="spread">
        <h2>
          {state.verified ? 'Check details' : 'Pending checks'}
        </h2>
        <button
          className="outline"
          disabled={blocked}
          onClick={() => run('verify')}
        >
          <RefreshCw size={16} />
          Run checks
        </button>
      </div>
      {state.verified && (
        <p className="muted">
          Chrome {state.chrome} · Experimental WebMCP ·{' '}
          {new Date(state.verified).toLocaleString()}
        </p>
      )}
      <Comparison state={state} />
      {state.verified && state.journeys?.length > 0 && (
        <div className="journeys">
          <h2>Record checks</h2>
          <p className="muted">Times exclude model requests.</p>
          {state.journeys.map((j) => (
            <details key={j.label}>
              <summary>
                <strong>{j.label}</strong>{' '}
                <span className={j.status === 'verified' ? 'passed' : ''}>
                  {j.status === 'verified'
                    ? 'Matched · ' + j.ms + ' ms'
                    : 'Review needed'}
                </span>
              </summary>
              {j.reason && <p>{j.reason}</p>}
              <ol>
                {j.steps.map((step) => (
                  <li key={step.label}>
                    {step.label}
                    <small>
                      {step.kind} · {step.ms} ms
                    </small>
                  </li>
                ))}
              </ol>
            </details>
          ))}
          <h2>Release checks</h2>
        </div>
      )}
      {state.checks.map((c) => (
        <div className="check" key={c}>
          <CircleCheck size={18} />
          {c}
        </div>
      ))}
    </div>
  )
}
function Changes({ state, blocked, run }) {
  const lines = state.patch.split('\n')
  const files = lines.filter((l) => l.startsWith('+++ ')).length
  const added = lines.filter((l) => l[0] === '+' && !l.startsWith('+++')).length
  const removed = lines.filter(
    (l) => l[0] === '-' && !l.startsWith('---'),
  ).length
  return (
    <div className="content">
      <Scene
        embedded
        id="changesVerdict"
        question="What exactly changed in the source?"
        verdict={
          <>
            {state.pending ? 'The proposed patch' : 'The active release'}{' '}
            touches{' '}
            <span className="keep">
              <em>{files}</em> {files === 1 ? 'file' : 'files'}:
            </span>{' '}
            {added} lines added, {removed} removed.
          </>
        }
        beats={[
          {
            kind: 'platform',
            text: 'The original Git checkout stays unchanged. The patch applies to a copy.',
          },
          {
            kind: 'tilt',
            text: state.pending
              ? 'This candidate stays separate from the active release until you activate it.'
              : 'Conversion took ' + state.seconds + ' s for this revision.',
          },
          {
            kind: 'resolution',
            text: state.pending
              ? 'Read the patch, verify it, then activate or discard it.'
              : 'Download the patch to apply it to your own checkout.',
          },
        ]}
      />
      <div className="spread">
        <h2>{state.pending ? 'Proposed changes' : 'Active release'}</h2>
        <a className="outline" href="/api/patch" download>
          <Glyph name="archive" size={16} />
          Download patch
        </a>
      </div>
      <p className="muted">
        {state.seconds}s · {state.revision.slice(0, 8)}
      </p>
      <ReleaseProofs state={state} />
      <Comparison state={state} />
      {state.pending && (
        <div className="actions">
          <button
            className="outline"
            disabled={blocked}
            onClick={() => run('discard')}
          >
            Discard changes
          </button>
          {state.verified ? (
            <button
              className="primary"
              disabled={blocked}
              onClick={() => run('approve')}
            >
              Activate preview
            </button>
          ) : (
            <button
              className="primary"
              disabled={blocked}
              onClick={() => run('verify')}
            >
              Verify patch
            </button>
          )}
        </div>
      )}
      <details className="patchReview" open={state.pending}>
        <summary>Source changes</summary>
        <pre role="region" tabIndex={0} aria-label="Source changes">
          {state.patch.split('\n').map((s, i) => (
            <span
              key={i}
              className={s[0] === '+' ? 'add' : s[0] === '-' ? 'del' : ''}
            >
              {s + '\n'}
            </span>
          ))}
        </pre>
      </details>
    </div>
  )
}
async function request(path, state, targetDigest) {
  const response = await fetch(
    '/api/' + path,
    path === 'state'
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: state.id,
            digest: state.digest,
            targetDigest,
          }),
        },
  )
  if (!response.ok)
    throw Error(
      response.status === 409
        ? 'Release changed. Refresh to retry.'
        : 'Workspace unavailable.',
    )
  return response.json()
}
function App() {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  const [page, choose] = useState(
    pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'Overview',
  )
  const fleet = useEvidence('/api/portfolio', undefined, state?.digest)
  const palette = useRef(),
    onboard = useRef()
  const [replay, setReplay] = useState('')
  function ask() {
    setChat(true)
    drawer.current.querySelector('input')?.focus()
  }
  async function verifyDrift() {
    choose('Drift')
    if (replay === 'Checking…') return
    setReplay('Checking…')
    try {
      const r = await fetch('/api/drift/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      const d = await r.json()
      if (!r.ok || !d.unchangedState || d.repairedPassed !== d.baselinePassed)
        throw Error()
      setReplay('Replay passed · ' + d.repairedPassed + '/' + d.baselinePassed)
    } catch {
      setReplay('Replay failed')
    }
  }
  useEffect(() => {
    function change() {
      const key = location.hash.slice(1)
      choose(pages.includes(key) ? key : 'Overview')
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    if (location.search === '?loading=1') return
    history.replaceState(
      null,
      '',
      pages.includes(page) && page !== 'Overview' ? '#' + page : '/',
    )
    window.scrollTo(0, 0)
  }, [page])
  const [chat, setChat] = useState(false)
  const modal = useRef(),
    drawer = useRef()
  useEffect(() => {
    if (!chat) return
    const dialog = drawer.current
    const wide = matchMedia('(min-width: 1100px)')
    function dock() {
      if (dialog.open) dialog.close()
      if (wide.matches) dialog.show()
      else dialog.showModal()
      dialog.querySelector('input')?.focus()
    }
    dock()
    wide.addEventListener('change', dock)
    function escape(e) {
      if (
        e.key === 'Escape' &&
        wide.matches &&
        !document.querySelector(':modal')
      )
        dialog.close()
    }
    window.addEventListener('keydown', escape)
    return () => {
      wide.removeEventListener('change', dock)
      window.removeEventListener('keydown', escape)
    }
  }, [chat])
  const [session, reset] = useState(0)
  async function run(path, targetDigest) {
    if (path === 'verify') choose('Verification')
    setBusy(path)
    setFailure('')
    try {
      const data = await request(path, state, targetDigest)
      setState(data)
      document.title = data.title + ' · OpenAgenticWeb'
      if (data.pending && !state?.pending) choose('Changes')
    } catch (e) {
      setFailure(e.message)
    } finally {
      setBusy('')
    }
  }
  useEffect(() => {
    run('state')
  }, [])
  useEffect(() => {
    // Keep polling through a failed tick with backoff, otherwise one dropped
    // request leaves every action locked behind a stage that already ended.
    if (!state?.stage || busy) return
    const t = setTimeout(() => run('state'), failure ? 6000 : 2500)
    return () => clearTimeout(t)
  }, [state, busy, failure])
  if (
    (!state && !failure) ||
    new URLSearchParams(location.search).get('loading') === '1'
  )
    return (
      <LoadingScreen
        fullscreen
        description="Checking verified application state"
      />
    )
  if (!state)
    return (
      <main>
        {failure || 'Loading release…'}
        {failure && <button onClick={() => run('state')}>Retry</button>}
      </main>
    )
  const blocked = !!busy || !!state.stage
  const status =
    failure ||
    state.failure ||
    state.stage ||
    (busy === 'verify'
      ? 'Running checks…'
      : state.pending
        ? 'Changes pending review.'
        : '')
  const apps = (
    state.catalog.length
      ? state.catalog
      : [{ title: state.title, port: location.port }]
  ).map((a) => ({
    ...a,
    href: workspace(a) + '#',
    stats: fleet?.apps.find((f) => f.title === a.title)?.active,
  }))
  const isApp = tabs.includes(page)
  const openOnboard = () => onboard.current.showModal()
  return (
    <>
      <aside className="rail">
        <div className="brand">
          <svg
            className="emblem"
            width="27"
            height="27"
            viewBox="0 0 24 24"
            stroke="currentColor"
            fill="none"
            strokeWidth="1.75"
            aria-hidden="true"
          >
            <path d={brand} />
            <circle cx="12" cy="12" r="2.4" fill="currentColor" />
            <circle cx="19" cy="5" r="2" fill="var(--positive)" />
          </svg>
          OpenAgenticWeb
        </div>
        <button className="find" onClick={() => palette.current.showModal()}>
          <Search size={16} />
          Search<kbd>⌘K</kbd>
        </button>
        <strong>Platform</strong>
        {platform.map((p) => (
          <button
            key={p}
            aria-current={p === page ? 'page' : undefined}
            onClick={() => choose(p)}
          >
            <Glyph name={p} />
            {p}
          </button>
        ))}
        <strong>Applications</strong>
        {apps.map((a) => (
          <a
            key={a.port}
            href={a.href + 'Release'}
            onClick={(e) => {
              if (a.title === state.title && !e.metaKey && !e.ctrlKey) {
                e.preventDefault()
                choose('Release')
              }
            }}
            aria-current={isApp && a.title === state.title ? 'page' : undefined}
          >
            <Glyph name={a.title} />
            {a.title}
            {a.stats && (
              <small>
                {a.stats.enabled}/{a.stats.total}
              </small>
            )}
          </a>
        ))}
        <button onClick={openOnboard}>
          <Plus size={17} />
          Add repository
        </button>
        <span className="pill">
          {fleet
            ? fleet.apps.length +
              ' applications · ' +
              fleet.totals.activeEnabled +
              '/' +
              fleet.totals.activeTotal +
              ' active'
            : 'Portfolio unavailable'}
        </span>
        <label className="theme">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            aria-hidden="true"
          >
            <g>
              <circle cx="12" cy="12" r="5" />
              <path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" />
            </g>
            <path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z" />
          </svg>
          <select
            id="theme"
            defaultValue={document.documentElement.dataset.preference}
            aria-label="Theme"
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </aside>
      <div className="desk">
        <header>
          <div className="bar">
            {isApp && <Glyph name={state.title} />}
            <span>{isApp ? state.title : 'Platform'} /</span>
            <h1>{page}</h1>
            <div className="actions">
              {isApp && (
                <>
                  <button
                    className="outline"
                    disabled={blocked || state.pending}
                    onClick={() => modal.current.showModal()}
                  >
                    Review conversion
                  </button>
                  <a
                    className="primary"
                    href={state.app}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {state.pending ? 'Open active preview' : 'Open preview'}
                  </a>
                </>
              )}
              {page === 'Overview' && (
                <button className="outline" onClick={openOnboard}>
                  Add repository
                </button>
              )}
              {page === 'Drift' && (
                <button
                  className="primary"
                  disabled={replay === 'Checking…'}
                  onClick={verifyDrift}
                >
                  Replay check
                </button>
              )}
              {page === 'Protocols' && (
                <a
                  className="primary"
                  href="/api/pr-kit.zip"
                  download
                  title={state.title}
                >
                  <Glyph name="archive" size={15} />
                  Export PR ZIP
                </a>
              )}
              <button className="ask" aria-haspopup="dialog" onClick={ask}>
                Ask
              </button>
            </div>
          </div>
        </header>
        <main>
          {page === 'Overview' && (
            <Portfolio choose={choose} catalog={state.catalog} data={fleet} />
          )}
          {page === 'Federation' && <Federation />}
          {page === 'Security' && <Security />}
          {page === 'Drift' && <Drift replay={replay} />}
          {page === 'Protocols' && <Protocols state={state} />}
          {isApp && (
            <>
              {status && (
                <div className="notice" role="status">
                  {status}
                  {failure && (
                    <button onClick={() => run('state')}>Refresh</button>
                  )}
                  {state.pending && page !== 'Changes' && (
                    <button onClick={() => choose('Changes')}>
                      Review changes
                    </button>
                  )}
                </div>
              )}
              <section>
                <nav aria-label="Application">
                  <div>
                    {tabs.map((t) => (
                      <button
                        key={t}
                        aria-current={page === t ? 'page' : undefined}
                        onClick={() => choose(t)}
                      >
                        <Glyph name={t} size={17} />
                        {t}
                      </button>
                    ))}
                  </div>
                  {state.verified && page !== 'Release' && (
                    <button
                      className="passed"
                      onClick={() => choose('Verification')}
                    >
                      <Check size={17} />
                      Checks ({state.checks.length})
                    </button>
                  )}
                </nav>
                {page === 'Outcomes' && (
                  <Outcomes key={state.digest} {...{ state, blocked, run }} />
                )}
                {page === 'Release' && (
                  <Release
                    key={state.digest}
                    state={state}
                    choose={choose}
                    run={run}
                    blocked={blocked}
                  />
                )}
                <div hidden={page !== 'Workflows'}>
                  <Workflows state={state} key={state.digest} />
                </div>
                {page === 'Readiness' && (
                  <Discoverability key={state.digest} state={state} />
                )}
                {page === 'Verification' &&
                  (busy === 'verify' ||
                  state.stage === 'Verifying workflows' ? (
                    <LoadingScreen title="Verifying release" />
                  ) : (
                    <Verification {...{ state, blocked, run }} />
                  ))}
                {page === 'Changes' && <Changes {...{ state, blocked, run }} />}
              </section>
            </>
          )}
        </main>
      </div>
      <CommandPalette
        dialog={palette}
        {...{ apps, ask }}
        choose={choose}
        onboard={openOnboard}
        replay={verifyDrift}
      />
      <OnboardModal dialog={onboard} />
      <dialog
        className="drawer assistantDock"
        onClose={(e) => {
          if (!e.currentTarget.open) {
            setChat(false)
            document.querySelector('.ask')?.focus()
          }
        }}
        ref={drawer}
        aria-label="Release assistant"
      >
        <button
          className="close"
          aria-label="Close release assistant"
          onClick={() => drawer.current.close()}
        >
          <X size={21} />
        </button>
        {chat && (
          <Boundary>
            <React.Suspense
              fallback={<LoadingScreen title="Connecting assistant" />}
            >
              <Assistant
                key={state.digest + session}
                reset={() => reset((n) => n + 1)}
                state={state}
                run={run}
                blocked={blocked}
              />
            </React.Suspense>
          </Boundary>
        )}
      </dialog>
      <dialog ref={modal} aria-labelledby="confirm">
        <h2 id="confirm">Conversion</h2>
        <p>Conversion sends source code externally. Charges apply.</p>
        <div className="actions">
          <button className="outline" onClick={() => modal.current.close()}>
            Cancel
          </button>
          <button
            className="primary"
            onClick={() => {
              modal.current.close()
              run('convert')
            }}
          >
            Start conversion
          </button>
        </div>
      </dialog>
    </>
  )
}
document.addEventListener('click', slideSelection, true)
createRoot(document.getElementById('root')).render(<App />)
