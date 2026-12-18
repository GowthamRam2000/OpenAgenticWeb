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
import CommandPalette, { platform, tabs, names } from './CommandPalette'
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
    if (c.effect === 'manual') return 'People only'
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
        question={'What may the AI do in ' + state.title + '?'}
        verdict={
          <>
            The AI reads <em>{tier('read')}</em> and fills in{' '}
            <em className="draft">{tier('draft')}</em> of{' '}
            {state.capabilities.length} jobs.{' '}
            {tier('manual') > 0 && (
              <span className="quiet">
                <span className="keep">
                  {tier('manual')} {tier('manual') === 1 ? 'is' : 'are'}
                </span>{' '}
                people only.
              </span>
            )}
          </>
        }
        beats={[
          {
            kind: 'platform',
            text: 'Reading only repeats what is already on the screen.',
          },
          {
            kind: 'tilt',
            text: 'Filling in stops before submit. A person checks it and presses the button.',
          },
          {
            kind: 'resolution',
            text: 'Switch any job off below. Every change is written to the change log.',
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
          Change log
        </button>
      </div>
      <dialog className="drawer policy" ref={audit} aria-label="Change log">
        <button className="outline" onClick={() => audit.current.close()}>
          Close
        </button>
        <h2>Change log</h2>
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
          {enabled.filter((c) => verification(c) === 'Verified').length} of{' '}
          {enabled.length} tested
        </strong>{' '}
        · {state.capabilities.length - enabled.length} people only
      </p>
      <span role="status" className="sr">
        {shown.length} jobs
      </span>
      <table aria-label="What the AI may do">
        <thead>
          <tr>
            <th className="workflow col-text" scope="col">
              Job
            </th>
            <th className="audience col-text" scope="col">
              Users
            </th>
            <th className="ceiling col-badge" scope="col">
              AI limit
            </th>
            <th className="policy-control col-action" scope="col">
              Switch
            </th>
            <th className="proof col-badge" scope="col">
              Test result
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
                      'People only'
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
                        className={status === 'People only' ? 'manual' : 'exception'}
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
        question="Does the new version work like the original?"
        verdict={
          state.verified ? (
            <>
              Yes. All <em>{state.checks.length}</em> tests passed.
            </>
          ) : (
            <>The tests have not run for this version yet.</>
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
            text: 'We open the original app and the new one side by side and compare them.',
          },
          records > 0 && {
            kind: 'tilt',
            text:
              records +
              (records === 1 ? ' test picks' : ' tests pick') +
              ' a new random record every time, so a saved answer cannot fake a pass.',
          },
          {
            kind: 'resolution',
            text: state.verified
              ? 'Run the tests again whenever the app changes.'
              : 'Run the tests before you switch this version on.',
          },
        ]}
      />
      <div className="spread">
        <h2>
          {state.verified ? 'Test details' : 'Pending tests'}
        </h2>
        <button
          className="outline"
          disabled={blocked}
          onClick={() => run('verify')}
        >
          <RefreshCw size={16} />
          Test run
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
          <h2>Random-record tests</h2>
          <p className="muted">Times leave out the AI's thinking time.</p>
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
          <h2>All tests</h2>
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
        question="What did we change in the code?"
        verdict={
          <>
            We added{' '}
            <span className="keep">
              <em>{added}</em> lines
            </span>{' '}
            in {files} {files === 1 ? 'file' : 'files'}.{' '}
            <span className="quiet">
              {removed === 0
                ? 'Nothing was removed.'
                : removed + (removed === 1 ? ' line' : ' lines') + ' removed.'}
            </span>
          </>
        }
        beats={[
          {
            kind: 'platform',
            text: 'Your original code is never edited. The changes go onto a copy.',
          },
          {
            kind: 'tilt',
            text: state.pending
              ? 'This new version stays separate until you switch it on.'
              : 'The AI wrote these changes in ' + state.seconds + ' s.',
          },
          {
            kind: 'resolution',
            text: state.pending
              ? 'Read the changes, test them, then switch on or throw away.'
              : 'Download the changes to add them to your own copy of the app.',
          },
        ]}
      />
      <div className="spread">
        <h2>{state.pending ? 'Pending version' : 'Current version'}</h2>
        <a className="outline" href="/api/patch" download>
          <Glyph name="archive" size={16} />
          Changes file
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
        <strong>All apps</strong>
        {platform.map((p) => (
          <button
            key={p}
            aria-current={p === page ? 'page' : undefined}
            onClick={() => choose(p)}
          >
            <Glyph name={p} />
            {names[p]}
          </button>
        ))}
        <strong>Your apps</strong>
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
          New app
        </button>
        <span className="pill">
          {fleet
            ? 'AI help: ' +
              fleet.totals.activeEnabled +
              ' of ' +
              fleet.totals.activeTotal +
              ' jobs'
            : 'Summary unavailable'}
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
            <span>{isApp ? state.title : 'All apps'} /</span>
            <h1>{names[page] ?? page}</h1>
            <div className="actions">
              {isApp && (
                <>
                  <button
                    className="outline"
                    disabled={blocked || state.pending}
                    onClick={() => modal.current.showModal()}
                  >
                    New conversion
                  </button>
                  <a
                    className="primary"
                    href={state.app}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {state.pending ? 'Current version preview' : 'Preview'}
                  </a>
                </>
              )}
              {page === 'Overview' && (
                <button className="outline" onClick={openOnboard}>
                  New app
                </button>
              )}
              {page === 'Drift' && (
                <button
                  className="primary"
                  disabled={replay === 'Checking…'}
                  onClick={verifyDrift}
                >
                  Retest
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
                  Setup kit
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
                        {names[t]}
                      </button>
                    ))}
                  </div>
                  {state.verified && page !== 'Release' && (
                    <button
                      className="passed"
                      onClick={() => choose('Verification')}
                    >
                      <Check size={17} />
                      {state.checks.length} tests passed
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
      <OnboardModal dialog={onboard} catalog={state.catalog} />
      <dialog
        className="drawer assistantDock"
        onClose={(e) => {
          if (!e.currentTarget.open) {
            setChat(false)
            document.querySelector('.ask')?.focus()
          }
        }}
        ref={drawer}
        aria-label="Questions"
      >
        <button
          className="close"
          aria-label="Close questions"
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
        <h2 id="confirm">New conversion</h2>
        <p>
          The AI reads the app's code on Azure and writes a new version. This
          costs money. The current version keeps running until you approve the
          new one.
        </p>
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
            Paid conversion
          </button>
        </div>
      </dialog>
    </>
  )
}
document.addEventListener('click', slideSelection, true)
createRoot(document.getElementById('root')).render(<App />)
