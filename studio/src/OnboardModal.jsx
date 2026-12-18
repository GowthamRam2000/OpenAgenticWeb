import { LoadingScreen } from './LoadingScreen'
import React, { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { stack, workspace } from './Portfolio'

// Three steps, each with its own button, and an ending that says what happens
// next. Only Paid conversion spends money: the server refuses it until the
// owner switches on paid AI, and it stops at the limit typed here.
const stepNames = ['Address', 'Lookup', 'Readiness check']
const stageNames = {
  'Validate repository': 'Address check',
  'Inspect stack & license': 'Language and licence',
  'Verify Spend Governor ceiling': 'Budget check',
  'Evaluate existing release or recipe plan': 'Tested-version search',
  'Ready for approved conversion': 'Result',
}
// The conversion's own stages, in order, as nouns.
const conversionStages = [
  ['clone', 'Copy'],
  ['discover', 'Setup'],
  ['install', 'Install'],
  ['launch', 'Start'],
  ['checks', 'Tests'],
]
const stopped = [
  [
    /^live-refused:not-enabled$/,
    'Paid conversion is not switched on yet, so nothing was spent.',
  ],
  [
    /^live-refused:/,
    'The spending limit did not reach the converter, so nothing was spent.',
  ],
  [
    /^(clone-failed|invalid-url|invalid-rev)$/,
    'The code could not be copied from GitHub.',
  ],
  [/^too-large$/, 'The app is too large to copy.'],
  [
    /^discover-over-limit$/,
    'The spending limit ran out before setup finished.',
  ],
  [/^discover-/, 'The AI could not work out how to set up this app.'],
  [/^lost$/, "The studio restarted, so this conversion's progress is lost."],
  [
    /^(revision|source)-mismatch$/,
    'The copied code changed during setup, so the conversion stopped.',
  ],
  [/^unsupported-runtime$/, "This app's language is not supported yet."],
  [/^install-/, "The app's packages could not be installed."],
  [/^sandbox-error$/, 'The sealed test space failed, not the app. Try again.'],
  [/^launch-failed$/, 'The app did not start.'],
  [/^checks-/, 'The app started but did not pass its tests.'],
]
function verdict(status) {
  if (status.state === 'running')
    return 'Converting. This can take up to an hour; the dialog can be closed.'
  if (status.state === 'completed')
    return 'Converted. The app installed, started and passed its tests in a sealed copy.'
  const reason = status.result?.reason ?? ''
  return (
    stopped.find(([test]) => test.test(reason))?.[1] ??
    'The conversion stopped before it finished.'
  )
}
const refusals = {
  402: 'That limit is more than the budget has left.',
  403: "Paid conversion needs the owner's budget approval in Admin settings first.",
  409: 'Another conversion is running. Try again when it ends.',
}

export default function OnboardModal({ dialog, catalog = [] }) {
  const [repo, edit] = useState(''),
    [info, set] = useState(),
    [steps, update] = useState([]),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [limit, setLimit] = useState(''),
    [conversion, track] = useState(null)
  const done = steps.length === 5
  const result = done ? steps[4] : null
  // The highlighted step is always the next thing to do.
  const step = done ? 4 : info ? 3 : 1
  // A matching, already-tested version is the only case with a ready app.
  const converted = result?.plan?.type === 'verified-release'
  const app = converted
    ? catalog.find((c) => c.revision === result.revision)
    : null
  const remaining = info?.budget?.remainingUsd ?? 0
  const converting = conversion?.state === 'running'
  function reset() {
    set(null)
    update([])
    fail('')
    track(null)
  }
  // Poll while the dialog is open and the conversion is running.
  useEffect(() => {
    if (!conversion || conversion.state !== 'running') return
    const id = conversion.intakeId
    const timer = setInterval(async () => {
      if (!dialog.current?.open) return
      try {
        const r = await fetch('/api/onboard/status/' + id)
        // Status lives in server memory; a restart forgets it.
        const next =
          r.status === 404
            ? { state: 'failed', result: { ok: false, reason: 'lost' } }
            : r.ok
              ? await r.json()
              : null
        if (!next) return
        track((now) => (now?.intakeId === id ? { ...now, ...next } : now))
      } catch {
        // A missed poll is retried on the next tick.
      }
    }, 2000)
    return () => clearInterval(timer)
  }, [conversion?.intakeId, conversion?.state])
  async function convert(e) {
    e.preventDefault()
    wait(true)
    fail('')
    try {
      const r = await fetch('/api/onboard/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo: repo.trim(),
          approved: true,
          maxUsd: Number(limit),
        }),
      })
      const body = await r.json().catch(() => ({}))
      if (!r.ok || !body.started) {
        fail(refusals[r.status] ?? 'The conversion could not start. Try again.')
        return
      }
      track({
        intakeId: body.intakeId,
        state: 'running',
        stages: [],
        spentUsd: 0,
      })
    } catch {
      fail('The conversion could not start. Try again.')
    } finally {
      wait(false)
    }
  }
  async function lookUp(e) {
    e.preventDefault()
    wait(true)
    reset()
    try {
      const r = await fetch(
        '/api/onboard/preflight?repo=' + encodeURIComponent(repo.trim()),
      )
      if (!r.ok) throw Error()
      set(await r.json())
    } catch {
      fail('A public GitHub address is needed, like the example.')
    } finally {
      wait(false)
    }
  }
  async function check() {
    wait(true)
    fail('')
    update([])
    try {
      const r = await fetch('/api/onboard/dry-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo: repo.trim() }),
      })
      if (!r.ok) throw Error()
      let buffer = '',
        count = 0
      for await (const chunk of r.body.pipeThrough(new TextDecoderStream())) {
        buffer += chunk
        const frames = buffer.split('\n\n')
        buffer = frames.pop()
        for (const frame of frames) {
          const data = JSON.parse(frame.split('data: ')[1])
          count++
          update((prev) => [...prev, data])
        }
      }
      if (count !== 5) throw Error()
    } catch {
      fail('The check stopped early. Try again.')
      update([])
    } finally {
      wait(false)
    }
  }
  return (
    <dialog ref={dialog} aria-label="New app" className="onboardDialog">
      <h2>New app</h2>
      <p className="lede">
        A free check of whether one of your apps can be made ready for AI.
      </p>
      <ol className="wizard">
        {stepNames.map((name, i) => (
          <li
            key={name}
            className={i + 1 < step ? 'done' : i + 1 === step ? 'now' : ''}
            aria-current={i + 1 === step ? 'step' : undefined}
          >
            <b>{i + 1 < step ? <Check size={13} /> : i + 1}</b>
            {name}
          </li>
        ))}
      </ol>
      <form className="onboard" onSubmit={lookUp}>
        <label htmlFor="repo">App's GitHub address</label>
        <input
          id="repo"
          required
          disabled={busy || converting}
          placeholder="https://github.com/kanboard/kanboard"
          value={repo}
          onChange={(e) => {
            edit(e.target.value)
            reset()
          }}
        />
        {info && (
          <dl className="facts">
            <div>
              <dt>Language</dt>
              <dd>{stack(info.stack) || 'Not known yet'}</dd>
            </div>
            <div>
              <dt>Licence</dt>
              <dd>{info.license || 'Not found'}</dd>
            </div>
            <div>
              <dt>Remaining budget</dt>
              <dd>${info.budget.remainingUsd.toFixed(2)}</dd>
            </div>
          </dl>
        )}
        {busy && (
          <LoadingScreen title={info ? 'Readiness check' : 'Lookup'} />
        )}
        {steps.length > 0 && !done && (
          <p aria-live="polite" className="progress">
            Step {steps.length} of 5 ·{' '}
            {stageNames[steps[steps.length - 1].stage] ??
              steps[steps.length - 1].stage}
          </p>
        )}
        {result && (
          <div
            className={'outcome ' + (converted ? 'ready' : 'waiting')}
            role="status"
          >
            {converted ? (
              <>
                <strong>Ready. This app is already converted and tested.</strong>
                <p>
                  {app
                    ? 'Open it to see what the AI may do and decide on the pilot.'
                    : 'Its tested version is not running here yet. Start the studio again to load it.'}
                </p>
              </>
            ) : (
              <>
                <strong>Not converted yet.</strong>
                <p>
                  Converting sends the code to Azure and costs money, so the
                  paid conversion needs the owner's budget approval.
                </p>
                <p>Budget remaining: ${remaining.toFixed(2)}</p>
              </>
            )}
          </div>
        )}
        {done && !converted && !result.local && !conversion && (
          <div className="spend">
            <label htmlFor="limit">Spending limit in dollars</label>
            <input
              id="limit"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              max={remaining}
              disabled={busy || remaining <= 0}
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            />
          </div>
        )}
        {conversion && (
          <div
            className={
              'outcome ' +
              (conversion.state === 'completed'
                ? 'ready'
                : conversion.state === 'failed'
                  ? 'stopped'
                  : 'waiting')
            }
            role="status"
          >
            <ol className="conversion" aria-label="Conversion stages">
              {conversionStages.map(([key, name], i) => {
                const seen = conversion.stages.find((s) => s.stage === key)
                const now =
                  !seen && converting && i === conversion.stages.length
                const state = seen?.status ?? (now ? 'now' : 'waiting')
                return (
                  <li
                    key={key}
                    className={state}
                    aria-current={now ? 'step' : undefined}
                  >
                    <b>
                      {state === 'passed' ? (
                        <Check size={13} />
                      ) : state === 'failed' ? (
                        <X size={13} />
                      ) : (
                        i + 1
                      )}
                    </b>
                    {name}
                  </li>
                )
              })}
            </ol>
            <strong>{verdict(conversion)}</strong>
            <p>Cost so far: ${(conversion.spentUsd ?? 0).toFixed(4)}</p>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button
            type="button"
            className="outline"
            onClick={() => dialog.current.close()}
          >
            Close
          </button>
          {step === 1 && (
            <button className="primary" disabled={busy}>
              Lookup
            </button>
          )}
          {step === 3 && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={check}
            >
              Readiness check
            </button>
          )}
          {done && app && (
            <a className="primary" href={workspace(app) + '#Release'}>
              {app.title} decision
            </a>
          )}
          {done && !converted && !result.local && !conversion && (
            <button
              type="button"
              className="primary"
              disabled={
                busy || !(Number(limit) > 0 && Number(limit) <= remaining)
              }
              onClick={convert}
            >
              Paid conversion
            </button>
          )}
          {done && !converted && (result.local || !conversion) && (
            <a className={result.local ? 'primary' : 'outline'} href="/admin">
              Admin settings
            </a>
          )}
        </div>
      </form>
    </dialog>
  )
}
