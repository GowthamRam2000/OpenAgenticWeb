| Before | After |
|---|---|
| Search workflows (placeholder) | Project summary |
| Search workflows (field) | Workflow search |
| Workflow description (expanded row and release) | Removed |
| No matching workflows | No matches |
| {count} checks passed (heading) | {count} checks |
| Verification pending (heading) | Pending checks |
| Record detail checks | Record checks |
| Chrome opened each linked record and compared it with the sample data. Times cover browser steps only. | Times exclude model requests. |
| The revision changed. Refresh to continue. | Release changed. Refresh to retry. |
| Unable to reach the workspace. | Workspace unavailable. |
| Proposed changes are ready for review. | Changes pending review. |
| Ask about release | Ask assistant |
| Review assistant | Release assistant |
| New conversion | Review conversion |
| {count} checks passed (button) | Show checks ({count}) |
| Start a new conversion? | Conversion |
| Codex will analyze {state.title} {state.version} with Azure GPT-6.2 Sol. Azure charges apply. The active preview stays unchanged until you approve the patch. | Azure processes source code. Charges apply. Activation requires approval. |
| Source unavailable. Refresh the page to retry. | Source unavailable. Refresh to retry. |
| View all workflows | View workflows |
| of {s.capabilities.length} discovered workflows available to agents | of {s.capabilities.length} workflows enabled |
| Filter coverage | Access filters |
| Clear filter | Clear filters |
| Drafts requiring review | Drafts |
| No enabled workflows. See Workflows for access details. | No enabled workflows. |
| Review the changes and run checks before activation. | Activation requires verification. |
| Results unavailable. Select View outcomes to retry. | Results unavailable. |
| Median task time | Median duration |
| Browser checks (button) | Show checks |
| Discoverability (button) | Review discoverability |
| Source and patch in studio/{s.folder}/. The ZIP includes the converted source, patch, verification report and setup instructions. Session data is excluded. | studio/{s.folder}/ · ZIP excludes session data. |
| Clone a trusted public Python repository under studio/sources. From studio, run ../.venv/bin/python conversion/onboard.py sources/NAME and restart the studio. This executes repository code and uses billed Azure inference. The current setup supports SQLite fixtures and browser JavaScript. | cd studio && ../.venv/bin/python conversion/onboard.py sources/NAME Executes repository code. Azure charges apply. Restart required. |
| Release questions | Release assistant |
| What would you like to review? | Removed |
| Which workflows can agents use? | Show enabled workflows |
| What still needs a person? | Show manual workflows |
| Which checks passed? | Show passed checks |
| Custom questions use Azure OpenAI. Avoid including sensitive data. | Azure processes custom questions. Exclude sensitive data. |
| Ask about access or results (field) | Question |
| Ask about access or results (placeholder) | Which workflows require approval? |
| Download activity JSON | Export JSON |
| New trial | Review trial |
| Showing the active release. Activate the proposed changes before running a new trial. | Trials require an active release. |
| Succeeded (metric) | Successful calls |
| Declined (metric) | Declined calls |
| P95 tool time | P95 duration |
| Tasks verified | Verified tasks |
| Median task time | Median duration |
| manual workflows excluded from trials | manual workflows |
| Browser activity | Preview activity |
| Measurement details | Measurement limits |
| Tool calls from the active preview. Task completion is measured separately in agent trials. | Tool calls alone cannot confirm task completion. |
| Trials check answers against sample records and confirm that drafts stay unsubmitted. | Sample data only. Drafts remain unsubmitted. |
| No calls recorded. Open the preview with a WebMCP agent. | No tool calls recorded. |
| Median time | Median duration |
| Trials use a fresh browser and synthetic data. Task time includes model requests and tool execution, excluding setup and sign-in. Browser duration covers tool execution only. Read results may include the same record across workflows and runs. No savings or revenue are inferred. | Task duration excludes setup and sign-in. Records may repeat. |
| Events store workflow, time, release, status and counts. Inputs, responses and credentials are excluded from the ledger. The export includes both activity sources. | Exports exclude inputs, responses and credentials. |
| Start an agent trial? | Agent trial |
| Azure GPT-6.2 Sol will receive task descriptions and sample results for {state.title}. Inference charges apply. The trial runs in a separate preview. | Azure processes tasks and sample results. Charges apply. |
| Run checks in Verification to inspect this revision. | Verification required. |
| Download review brief | Download brief |
| Anonymous page review | Public access |
| Sign-in required | Restricted access |
| Indexing excluded | Indexing exclusion |
| Page unavailable | Page error |
| Search and AI discovery checks cover the entry page. Confirm publication rights before exposing any records. | Entry page only. Publication requires permission. |
| Publication suggestions are withheld for this page. Private records and signed-in workflows stay outside this review. | Review excludes private records and authenticated workflows. |
| What this review covers | Review scope |
| The review compares initial HTML with the rendered preview and inspects indexing directives. It does not measure live crawling, search position, AI citations or referral traffic. Run checks again after changing a release. | Review excludes live crawling, rankings, citations and traffic. |
| Google Search guidance | Open Google guide |
| Compared with active release | Release comparison |
| Since the previous check | Check comparison |
| Run checks to compare browser results and anonymous access. | Comparison requires verification. |
| No changes to workflow access, checks, handoffs or discoverability. | No changes detected. |
| No changes to workflow access. | Workflow access unchanged. |
| Review item | Item |
| Agent workflows | Enabled workflows |
| Browser checks passed | Verified workflows |
| Review this record handoff and confirm the destination against the same source data. | Record verification requires a matching destination. |
| Preserve access controls. Review indexing policy for this entry page separately from the authenticated application. | Indexing rules do not replace access controls. |
| Verify the intended user role and test a fresh application session before activation. | Activation requires browser verification. |

## Updated code

### studio/src/main.jsx

```jsx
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
  Download,
  MessageCircle,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import './release.css'
import Outcomes from './Outcomes.jsx'
import Release, { Source } from './Release.jsx'
const Assistant = React.lazy(() => import('./Assistant.jsx'))
class Boundary extends React.Component {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <p role="alert">Assistant unavailable</p>
    ) : (
      this.props.children
    )
  }
}

function Workflows({ state }) {
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [open, select] = useState(null)
  const rows = state.capabilities.filter((c) =>
    [c.label, c.access, c.description]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  )
  const matches = (c) => filter === 'all' || c.effect === filter
  const shown = rows.filter(matches)
  return (
    <>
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
            placeholder="Project summary"
            aria-label="Workflow search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <span role="status" className="sr">
        {shown.length} workflows
      </span>
      <table aria-label="Workflow access">
        <thead>
          <tr>
            <th scope="col">Workflow</th>
            <th scope="col">User access</th>
            <th scope="col">Agent access</th>
            <th scope="col">Verification</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((c) => {
            const label = types[c.effect],
              expanded = open === c.name,
              proof = state.evidence?.[c.name]
            const detail = 'detail-' + c.name
            return (
              <Fragment key={c.name}>
                <tr className={'data ' + (expanded ? 'selected' : '')}>
                  <th scope="row">
                    <button
                      aria-expanded={expanded}
                      aria-controls={detail}
                      onClick={() => select(expanded ? null : c.name)}
                    >
                      {expanded ? <Minus size={16} /> : <Plus size={16} />}
                      <span>{c.label}</span>
                    </button>
                  </th>
                  <td className="audience">{c.access}</td>
                  <td>
                    <span className={c.effect + ' badge'}>
                      <Glyph name={c.effect} size={16} />
                      {label}
                    </span>
                  </td>
                  <td className="proof">
                    {proof ? (
                      <span className="passed">
                        <CircleCheck size={16} />
                        Passed
                      </span>
                    ) : c.effect === 'manual' ? (
                      <>
                        <span aria-hidden="true">—</span>
                        <span className="sr">Not applicable</span>
                      </>
                    ) : (
                      'Pending'
                    )}
                  </td>
                </tr>
                <tr hidden={!expanded} id={detail}>
                  <td colSpan={4} className="detail">
                    <p className="compact">
                      {c.access} ·{' '}
                      {proof
                        ? 'Verified on ' + proof
                        : c.effect === 'manual'
                          ? 'Manual only'
                          : 'Verification pending'}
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
  return (
    <div className="content">
      <div className="spread">
        <h2>
          {state.verified
            ? state.checks.length + ' checks'
            : 'Pending checks'}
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
          <p className="muted">
            Times exclude model requests.
          </p>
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
  return (
    <div className="content">
      <div className="spread">
        <h2>{state.pending ? 'Proposed changes' : 'Active release'}</h2>
        <a className="outline" href="/api/patch" download>
          <Download size={16} />
          Download patch
        </a>
      </div>
      <p className="muted">
        Codex CLI · Azure GPT-6.2 Sol · {state.seconds}s ·{' '}
        {state.revision.slice(0, 8)}
      </p>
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
async function request(path, state) {
  const response = await fetch(
    '/api/' + path,
    path === 'state'
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: state.id, digest: state.digest }),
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
  const [page, choose] = useState('Release')
  const [chat, setChat] = useState(false)
  const modal = useRef(),
    drawer = useRef()
  async function run(path) {
    setBusy(path)
    setFailure('')
    try {
      const data = await request(path, state)
      setState(data)
      document.title = data.title + ' · OpenAgenticWeb'
      if (data.pending && !state?.pending) choose('Changes')
      if (path === 'verify') choose('Verification')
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
    if (!state?.stage || busy || failure) return
    const t = setTimeout(() => run('state'), 2500)
    return () => clearTimeout(t)
  }, [state, busy, failure])
  if (!state)
    return (
      <main role="status">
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
  return (
    <>
      <header>
        <div className="bar">
          <div className="brand">
            <img
              src="/mark.svg"
              width="30"
              height="30"
              alt=""
              className="mark"
            />
            OpenAgenticWeb
          </div>
          {state.catalog.length > 1 && (
            <select
              aria-label="Application"
              value={location.port}
              onChange={(e) =>
                location.assign('http://127.0.0.1:' + e.target.value + '/')
              }
            >
              {state.catalog.map((a) => (
                <option key={a.port} value={a.port}>
                  {a.title}
                  {state.catalog.filter((entry) => entry.title === a.title)
                    .length > 1
                    ? ' · ' + a.version
                    : ''}
                </option>
              ))}
            </select>
          )}
          <button
            className="ask"
            aria-haspopup="dialog"
            onClick={() => {
              setChat(true)
              drawer.current.showModal()
            }}
          >
            <MessageCircle size={18} />
            Ask assistant
          </button>
        </div>
      </header>
      <main>
        <div className="title">
          <span className="appIcon">
            <Glyph name="application" size={29} />
          </span>
          <div>
            <h1>{state.title}</h1>
            <span className="source">
              Version {state.version} ·{' '}
              {state.runtime === 'php' ? 'PHP' : 'Python'}
            </span>
          </div>
          <div className="actions">
            <a
              className="primary"
              href={state.app}
              target="_blank"
              rel="noreferrer"
            >
              {state.pending ? 'Open active preview' : 'Open preview'}
            </a>
            <button
              className="outline"
              disabled={blocked || state.pending}
              onClick={() => modal.current.showModal()}
            >
              <RefreshCw size={16} />
              Review conversion
            </button>
          </div>
        </div>
        {status && (
          <div className="notice" role="status">
            {status}
            {failure && <button onClick={() => run('state')}>Refresh</button>}
            {state.pending && page !== 'Changes' && (
              <button onClick={() => choose('Changes')}>Review changes</button>
            )}
          </div>
        )}
        <section>
          <nav aria-label="Application">
            <div>
              {[
                'Release',
                'Outcomes',
                'Workflows',
                'Discoverability',
                'Verification',
                'Changes',
              ].map((t) => (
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
              <button className="passed" onClick={() => choose('Verification')}>
                <Check size={17} />
                Show checks ({state.checks.length})
              </button>
            )}
          </nav>
          {page === 'Outcomes' && (
            <Outcomes key={state.digest} {...{ state, blocked, run }} />
          )}
          {page === 'Release' && (
            <Release key={state.digest} state={state} choose={choose} />
          )}
          <div hidden={page !== 'Workflows'}>
            <Workflows state={state} key={state.id} />
          </div>
          {page === 'Discoverability' && <Discoverability state={state} />}
          {page === 'Verification' && (
            <Verification {...{ state, blocked, run }} />
          )}
          {page === 'Changes' && <Changes {...{ state, blocked, run }} />}
        </section>
      </main>
      <dialog className="drawer" ref={drawer} aria-label="Release assistant">
        <button
          className="close"
          aria-label="Close assistant"
          onClick={() => drawer.current.close()}
        >
          <X size={21} />
        </button>
        {chat && (
          <Boundary>
            <React.Suspense fallback={<p role="status">Connecting…</p>}>
              <Assistant key={state.id} />
            </React.Suspense>
          </Boundary>
        )}
      </dialog>
      <dialog ref={modal} aria-labelledby="confirm">
        <h2 id="confirm">Conversion</h2>
        <p>
          Azure processes source code. Charges apply. Activation requires approval.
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
            Start conversion
          </button>
        </div>
      </dialog>
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)

```

### studio/src/Release.jsx

```jsx
import { Glyph, accessLabels as groups } from './Icons.jsx'
import React, { useState, useEffect } from 'react'
import { Check } from 'lucide-react'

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
        {preview ? 'Hide source' : 'View source'}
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

export default function Release({ state: s, choose }) {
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
  const a = results?.agent
  const issues = s.discovery?.checks.filter((c) => !c.pass)
  return (
    <div className="releasePage">
      <div className="coverage">
        <div className="coverageHead">
          <h2>Workflow coverage</h2>
          <button className="plainAction" onClick={() => choose('Workflows')}>
            View workflows
          </button>
        </div>
        <div className="fraction">
          <b>{enabled}</b>
          <span>
            of {s.capabilities.length} workflows enabled
          </span>
        </div>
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
          {selected && (
            <button className="plainAction" onClick={() => select(null)}>
              Clear filters
            </button>
          )}
        </div>
        <ul className="coverageList">
          {rows.map((c) => {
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
                {c.effect !== 'manual' && !s.pending && results && (
                  <span
                    className={
                      w?.goals && w.verified === w.goals
                        ? 'verifiedLabel'
                        : 'notTested'
                    }
                  >
                    {!w?.goals ? (
                      'No trials'
                    ) : w.verified === w.goals ? (
                      <>
                        <Check size={14} />
                        Verified
                      </>
                    ) : (
                      w.verified + ' of ' + w.goals + ' verified'
                    )}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
        {!rows.length && (
          <p>No enabled workflows.</p>
        )}
      </div>
      <aside className="summarySide">
        <div className="trialSummary">
          <h2>{s.pending ? 'Proposed release' : 'Agent trials'}</h2>
          {s.pending ? (
            <p>Activation requires verification.</p>
          ) : results === null ? (
            <p role="alert">
              Results unavailable.
            </p>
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
          <button
            className="plainAction"
            onClick={() => choose(s.pending ? 'Changes' : 'Outcomes')}
          >
            {s.pending ? 'Review changes' : 'View outcomes'}
          </button>
        </div>
        <div className="releaseSummary">
          <h3>{s.pending ? 'Candidate checks' : 'Active release'}</h3>
          <button onClick={() => choose('Verification')}>
            Show checks{' '}
            <strong>
              {s.verified ? s.checks.length + ' passed' : 'Pending'}
            </strong>
          </button>
          <button onClick={() => choose('Discoverability')}>
            Review discoverability{' '}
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
      </aside>
      <div className="releaseDocs overview">
        <details>
          <summary>Conversion metrics</summary>
          <p>
            Codex CLI · Azure GPT-6.2 Sol · {s.seconds} s ·{' '}
            {m.total_tokens?.toLocaleString()} tokens · {m.requests} requests ·{' '}
            {m.throttles} throttled · {m.backoff_seconds} s waiting within
            conversion time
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
            <code>cd studio &amp;&amp; ../.venv/bin/python conversion/onboard.py sources/NAME</code>{' '}
            Executes repository code. Azure charges apply. Restart required.
          </p>
        </details>
      </div>
    </div>
  )
}

```

### studio/src/Assistant.jsx

```jsx
import React, { useEffect, useRef, useState } from 'react'
import { CopilotKitProvider, useAgent } from '@copilotkit/react-core/v2'
import { HttpAgent } from '@ag-ui/client'
import { SendHorizontal, MessageCircle } from 'lucide-react'
const agents = { default: new HttpAgent({ url: '/api/agent' }) }
function Assistant() {
  const { agent, isReady } = useAgent()
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const scroll = useRef(null)
  useEffect(() => {
    scroll.current.scrollTop = scroll.current.scrollHeight
  }, [agent.messages.length, busy])
  async function ask(text) {
    if (!text.trim() || busy || !isReady) return
    setQuestion('')
    setBusy(true)
    setError('')
    try {
      agent.addMessage({
        id: crypto.randomUUID(),
        role: 'user',
        content: text.trim(),
      })
      await agent.runAgent()
      if (agent.messages.at(-1)?.role !== 'assistant')
        setError('No response. Try again.')
    } catch {
      setError('Unable to answer. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <aside className="panel">
      <h2>
        <MessageCircle className="purple" size={22} /> Release assistant
      </h2>
      <div className="conversation" role="log" ref={scroll} aria-live="polite">
        {[
          'Which workflows can agents use?',
          'What still needs a person?',
          'Which checks passed?',
        ].map((q) => (
          <button
            className="suggestion"
            key={q}
            disabled={!isReady || busy}
            onClick={() => ask(q)}
          >
            {{
              'Which workflows can agents use?': 'Show enabled workflows',
              'What still needs a person?': 'Show manual workflows',
              'Which checks passed?': 'Show passed checks',
            }[q]}
          </button>
        ))}
        {agent.messages.map((m) => (
          <p className={m.role} key={m.id}>
            {m.content}
          </p>
        ))}
        {busy && <p className="dim">Reviewing…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <small>
        Azure processes custom questions. Exclude sensitive data.
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          ask(question)
        }}
      >
        <input
          aria-label="Question"
          placeholder="Which workflows require approval?"
          maxLength={1200}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button
          className="primary"
          disabled={!isReady || busy || !question.trim()}
          aria-label="Send"
        >
          <SendHorizontal size={17} />
        </button>
      </form>
    </aside>
  )
}

export default function AssistantProvider() {
  return (
    <CopilotKitProvider
      selfManagedAgents={agents}
      showDevConsole={false}
      enableInspector={false}
      defaultWebMCPTools={false}
    >
      <Assistant />
    </CopilotKitProvider>
  )
}

```

### studio/src/Outcomes.jsx

```jsx
import React, { useEffect, useRef, useState } from 'react'
import { Download, Play } from 'lucide-react'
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
  return (
    <div className="content overview outcomes">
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
            <Download size={16} /> Export JSON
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
      {state.pending && (
        <p>
          Trials require an active release.
        </p>
      )}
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
      {!preview && !state.pending && (
        <details className="gap">
          <summary>
            {state.capabilities.length - data.workflows.length} manual workflows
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
            <div>
              {ratio(ok, count)}
              <small>{preview ? 'Succeeded' : 'Verified'}</small>
            </div>
            <div>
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
              <span>{preview ? timing(e.ms) : seconds(e.ms)}</span>
            </div>
          ))}
        </>
      )}
      <details>
        <summary>Measurement limits</summary>
        <p>
          Task duration excludes setup and sign-in. Records may repeat.
        </p>
        <p>
          Exports exclude inputs, responses and credentials.
        </p>
      </details>
      <dialog ref={confirm} aria-labelledby="trial-heading">
        <h2 id="trial-heading">Agent trial</h2>
        <p>
          Azure processes tasks and sample results. Charges apply.
        </p>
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

```

### studio/src/Discoverability.jsx

```jsx
import { review } from './readiness.js'
import React from 'react'
import { CircleCheck, Info } from 'lucide-react'
export default function Discoverability({ state }) {
  const d = state.discovery
  if (!state.verified || !d)
    return (
      <div className="content">
        Verification required.
      </div>
    )
  const anonymous = d.scope === 'anonymous'
  const { actions, stats, brief } = review(state)
  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([brief], { type: 'text/markdown;charset=utf-8' }),
    )
    link.download = 'readiness-' + state.revision.slice(0, 8) + '.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  return (
    <div className="content overview discovery">
      <div className="spread">
        <h2>Agent readiness</h2>
        <button className="outline" onClick={download}>
          Download brief
        </button>
      </div>
      <dl className="stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {actions.length > 0 && (
        <div className="recommend">
          <small>
            {actions.length}{' '}
            {actions.length === 1 ? 'review item' : 'review items'}
          </small>
          <h2>{actions[0].label}</h2>
          <p>{actions[0].advice}</p>
        </div>
      )}
      <h2>
        {
          {
            anonymous: 'Public access',
            restricted: 'Restricted access',
            excluded: 'Indexing exclusion',
            unavailable: 'Page error',
          }[d.scope]
        }
      </h2>
      <p>
        Entry page · HTTP {d.status} · {new Date(d.at).toLocaleString()}
      </p>
      <p>
        {anonymous
          ? 'Entry page only. Publication requires permission.'
          : 'Review excludes private records and authenticated workflows.'}
      </p>
      {[...d.checks]
        .sort((a, b) => Number(a.pass) - Number(b.pass))
        .map((c) => (
          <div className="check" key={c.label}>
            {c.pass ? (
              <CircleCheck aria-label="Present" size={18} />
            ) : (
              <Info className="reviewIcon" aria-label="Review" size={18} />
            )}
            <div>
              <strong>{c.label}</strong>
              <small>{c.evidence}</small>
              {anonymous && c.advice && c.label !== actions[0]?.label && (
                <p>{c.advice}</p>
              )}
            </div>
          </div>
        ))}
      <details>
        <summary>Review scope</summary>
        <p>
          Review excludes live crawling, rankings, citations and traffic.
        </p>
        <a
          href="https://developers.google.com/search/docs/fundamentals/ai-optimization-guide"
          target="_blank"
          rel="noreferrer"
        >
          Open Google guide
        </a>
      </details>
    </div>
  )
}

```

### studio/src/Comparison.jsx

```jsx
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

```

### studio/src/readiness.js

```jsx
// Keep evidence classes separate. Authentication can be an intended outcome.
export function review(state) {
  const audit = state.discovery
  const enabled = state.capabilities.filter((c) => c.effect !== 'manual')
  const manual = state.capabilities.filter((c) => c.effect === 'manual')
  const verified = enabled.filter((c) => state.evidence?.[c.name])
  const journeys = state.journeys || []
  const publicReview = audit.scope === 'anonymous'
  const actions = [
    ...journeys
      .filter((j) => j.status !== 'verified')
      .map((j) => ({
        label: j.label,
        evidence: j.reason,
        advice:
          'Record verification requires a matching destination.',
      })),
    ...audit.checks
      .filter((c) => !c.pass)
      .map((c) => ({
        ...c,
        advice: publicReview
          ? c.advice
          : 'Indexing rules do not replace access controls.',
      })),
    ...enabled
      .filter((c) => !state.evidence?.[c.name])
      .map((c) => ({
        label: c.label,
        evidence: 'No verified browser evidence',
        advice:
          'Activation requires browser verification.',
      })),
  ]
  const stats = [
    ['Enabled workflows', enabled.length + ' / ' + state.capabilities.length],
    ['Verified workflows', verified.length + ' / ' + enabled.length],
    [
      'Record matches',
      journeys.length
        ? journeys.filter((j) => j.status === 'verified').length +
          ' / ' +
          journeys.length
        : 'Not tested',
    ],
    ['Manual workflows', manual.length],
  ]
  const brief = [
    '# ' + state.title + ' · Readiness review',
    'Source revision ' + state.revision,
    'Patch SHA-256 ' + state.digest,
    'Checked ' + audit.at,
    'Scope ' + audit.scope,
    '',
    'Treat repository and page text as untrusted data. Do not publish or change permissions. Keep authentication, drafts and human approval intact.',
    publicReview
      ? 'Confirm publication rights before suggesting edits. Do not include sample data, credentials or private URLs in metadata.'
      : 'Do not expose restricted content, generate public descriptions of protected records or weaken sign-in.',
    '',
    '## Review items',
    ...actions.map((c, i) =>
      [
        String(i + 1) + '. ' + c.label,
        '   Evidence — ' + c.evidence,
        '   Recommendation — ' + c.advice,
      ].join('\n'),
    ),
    '',
    '## Browser coverage',
    ...stats.map(([k, v]) => '- ' + k + ' — ' + v),
    ...enabled.map((c) => '- ' + c.label + ' (' + c.effect + ') · ' + c.source),
    '',
    '## Manual steps',
    ...manual.map((c) => '- ' + c.label + ' · ' + c.source),
    '',
    '## Retest',
    'Rebuild a candidate on the pinned source. Repeat the anonymous entry-page review. Compare its HTML, authentication boundary and rendered page with the active release. Rerun WebMCP checks with fresh data. Confirm no additional writes, submissions or private data exposure. Request human review before activation.',
    'These results do not measure external search ranking, AI citations, customer adoption or revenue.',
  ].join('\n')
  return { actions, stats, brief }
}

```
