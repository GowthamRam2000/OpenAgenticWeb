import { LoadingScreen } from './LoadingScreen'
import React, { useState } from 'react'
import { Check } from 'lucide-react'
import { stack, workspace } from './Portfolio'

// Three steps, each with its own button, and an ending that says what happens
// next. Nothing here sends code anywhere or spends money.
const stepNames = ['Address', 'Lookup', 'Readiness check']
const stageNames = {
  'Validate repository': 'Address check',
  'Inspect stack & license': 'Language and licence',
  'Verify Spend Governor ceiling': 'Budget check',
  'Evaluate existing release or recipe plan': 'Tested-version search',
  'Ready for approved conversion': 'Result',
}

export default function OnboardModal({ dialog, catalog = [] }) {
  const [repo, edit] = useState(''),
    [info, set] = useState(),
    [steps, update] = useState([]),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const done = steps.length === 5
  const result = done ? steps[4] : null
  // The highlighted step is always the next thing to do.
  const step = done ? 4 : info ? 3 : 1
  // A matching, already-tested version is the only case with a ready app.
  const converted = result?.plan?.type === 'verified-release'
  const app = converted
    ? catalog.find((c) => c.revision === result.revision)
    : null
  function reset() {
    set(null)
    update([])
    fail('')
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
          disabled={busy}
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
                  First, someone copies the app's code to this computer and
                  reviews it. Converting then sends the code to Azure and costs
                  money, so an administrator must switch on paid AI and set a
                  spending limit.
                </p>
              </>
            )}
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
          {done && !converted && (
            <a className="primary" href="/admin">
              Admin settings
            </a>
          )}
        </div>
      </form>
    </dialog>
  )
}
