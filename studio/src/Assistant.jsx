import { LoadingScreen } from './LoadingScreen'
import { Button } from './components/ui/button'
import { Separator } from './components/ui/separator'
import { Glyph } from './Icons.jsx'
import { Provenance } from './ProofSeal.jsx'
import { useEvidence, upliftLabel } from './Portfolio.jsx'
import React, { useEffect, useRef, useState } from 'react'
import { CopilotKitProvider, useAgent } from '@copilotkit/react-core/v2'
import { HttpAgent } from '@ag-ui/client'
// The server grounds each turn independently. Keep prior tool results local.
class ReleaseAgent extends HttpAgent {
  requestInit(input) {
    return super.requestInit({ ...input, messages: input.messages.slice(-1) })
  }
}
function Assistant({ state, run, blocked, reset }) {
  const { agent, isReady } = useAgent()
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dismissed, dismiss] = useState(false)
  const [calls, setCalls] = useState([])
  const proposal = agent.state?.proposal
  const target = state.history
    .filter((v) => !v.active)
    .sort((a, b) => Date.parse(b.verified) - Date.parse(a.verified))[0]
  const available =
    proposal &&
    proposal.digest === state.digest &&
    (proposal.action !== 'rollback' ||
      proposal.targetDigest === target?.digest) &&
    !dismissed &&
    !busy &&
    !error
  function approve() {
    dismiss(true)
    if (proposal.action === 'rollback')
      run('releases/rollback', proposal.targetDigest)
    else if (proposal.action === 'export') {
      const link = document.createElement('a')
      link.href = '/api/readiness/remediation.zip'
      link.download = 'remediation.zip'
      link.click()
    }
  }
  const scroll = useRef(null)
  useEffect(() => {
    scroll.current.scrollTop = 0
  }, [busy])
  async function ask(text) {
    if (!text.trim() || busy || !isReady) return
    setQuestion('')
    dismiss(false)
    setBusy(true)
    setError('')
    try {
      agent.addMessage({
        id: crypto.randomUUID(),
        role: 'user',
        content: text.trim(),
      })
      setCalls([])
      await agent.runAgent(
        {},
        {
          onToolCallStartEvent({ event }) {
            setCalls((list) => [...list, event.toolCallName])
          },
        },
      )
      if (agent.messages.at(-1)?.role !== 'assistant')
        setError('No response. Try again.')
    } catch {
      setError('Unable to answer. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const manual = state.capabilities.filter((c) => c.effect === 'manual')
  const enabled = state.capabilities.length - manual.length
  const data = useEvidence('/api/readiness', state.digest)
  const governance = useEvidence('/api/benchmarks', state.digest)?.governance
  const uplift = useEvidence('/api/portfolio')?.uplift.find(
    (u) => u.digest === state.digest,
  )
  const targetName = 'Previous release'
  const destination = target
    ? targetName + ' (' + target.after.enabled + '/' + target.after.total + ')'
    : 'No previous release'
  const checks = state.verified
    ? state.checks.length + ' checks passed'
    : 'Checks pending'
  const access = governance
    ? 'Role permissions ' +
      governance.rbac +
      ' · Records ' +
      (governance.zeroMutation ? 'unchanged' : 'unconfirmed')
    : 'Access evidence unavailable'
  const audit = data?.readiness
  const rows = [
    [
      'Workflows',
      'Manual boundaries',
      manual.length + ' manual · ' + (manual[0]?.label ?? 'None'),
    ],
    [
      'Readiness',
      'Readiness gaps',
      audit ? audit.score + '/100 · ' + audit.scope : 'No matching audit',
    ],
    [
      'Release',
      'Export recommended fixes',
      data ? '6 reviewable files · review before download' : 'No matching pack',
      'Review',
    ],
    [
      'Changes',
      'Review previous release',
      destination,
      target ? 'Approval' : null,
    ],
    [
      'Security',
      'Checks and access',
      state.checks.length +
        ' checks · ' +
        (governance?.rbac === 'denial verified'
          ? 'Role permissions verified'
          : 'Role permissions ' + (governance?.rbac ?? 'pending')) +
        ' · Records ' +
        (governance?.zeroMutation ? 'unchanged' : 'unconfirmed'),
    ],
  ]
  const messages = agent.messages
  const start = messages.findLastIndex((m) => m.role === 'user')
  const response = messages
    .slice(start + 1)
    .findLast((m) => m.role === 'assistant' && m.content)
  const completed = agent.state?.completed ?? []
  const rollback = proposal?.action === 'rollback'
  return (
    <aside className="panel" aria-label="Release review">
      <div className="assistantHead">
        <h2>Release assistant</h2>
        <button onClick={reset} disabled={busy}>
          New
        </button>
      </div>
      <div className="context">
        <span className="pill">
          {state.title} · {enabled}/{state.capabilities.length}
        </span>
        <div>
          {checks}
          <span>{manual.length} manual</span>
          {upliftLabel(uplift)}
        </div>
      </div>
      <div className="conversation" ref={scroll}>
        {start < 0 ? (
          <div className="reviewRows">
            {rows.map(([icon, title, preview, tag]) => (
              <button
                key={title}
                disabled={!isReady}
                onClick={() => ask(title)}
              >
                <Glyph name={icon} size={22} />
                <span>
                  <strong>{title}</strong>
                  <small>{preview}</small>
                </span>
                {tag ? <small>{tag}</small> : <span aria-hidden="true">›</span>}
              </button>
            ))}
          </div>
        ) : (
          <article aria-live="polite">
            <h3>{messages[start].content}</h3>
            <details className="trace" key={messages[start].id} open={busy}>
              <summary>Trace · {completed.length} steps</summary>
              <ol>
                {calls.map((name, i) => (
                  <li key={i}>
                    {completed[i] ?? agent.state.step} <code>{name}</code>
                  </li>
                ))}
              </ol>
            </details>
            {busy && !response && (
              <LoadingScreen title={agent.state?.step || 'Reviewing release'} />
            )}
            {response && <p>{response.content}</p>}
            {messages[start].content === 'Checks and access' && <p>{access}</p>}
            {error && <p role="alert">{error}</p>}
            {available && (
              <div className="proposal">
                <strong>
                  {rollback
                    ? 'Restore ' + destination
                    : 'Download recommended fixes'}
                </strong>
                <p>
                  {rollback
                    ? state.title +
                      ' · ' +
                      enabled +
                      ' of ' +
                      state.capabilities.length +
                      ' workflows currently enabled.'
                    : (data
                        ? Object.keys(data.remediation).length + ' files · '
                        : '') + 'Review before publishing.'}
                </p>
                <Separator />
                <details>
                  <summary>Technical provenance</summary>
                  <Provenance
                    digest={proposal.targetDigest ?? state.digest}
                    label={rollback ? 'Previous release' : 'Source release'}
                  />
                  {!rollback && <code>{proposal.destination}</code>}
                </details>
                <div className="actions">
                  <button onClick={() => dismiss(true)}>Dismiss</button>
                  <Button disabled={blocked} onClick={approve}>
                    {rollback ? 'Roll back' : 'Download'}
                  </Button>
                </div>
              </div>
            )}
          </article>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          ask(question)
        }}
      >
        <input
          autoFocus
          aria-label="Question"
          placeholder={state.title + ' readiness gaps'}
          maxLength={1200}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <small>Exclude sensitive data</small>
        <button
          className="primary"
          disabled={!isReady || busy || !question.trim()}
        >
          Ask
        </button>
      </form>
    </aside>
  )
}

export default function AssistantProvider(props) {
  const [agents] = useState(() => ({
    default: new ReleaseAgent({ url: '/api/agent' }),
  }))
  return (
    <CopilotKitProvider
      selfManagedAgents={agents}
      showDevConsole={false}
      enableInspector={false}
      defaultWebMCPTools={false}
    >
      <Assistant {...props} />
    </CopilotKitProvider>
  )
}
