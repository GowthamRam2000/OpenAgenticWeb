import { LoadingScreen } from './LoadingScreen'
import { onboardBlueprint } from './generated/artwork.js'
import React, { useState } from 'react'
import { stack } from './Portfolio'
export default function OnboardModal({ dialog }) {
  const [repo, edit] = useState(''),
    [info, set] = useState(),
    [steps, update] = useState([]),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  async function submit(e) {
    e.preventDefault()
    wait(true)
    fail('')
    update([])
    try {
      if (!info) {
        const r = await fetch(
          '/api/onboard/preflight?repo=' + encodeURIComponent(repo.trim()),
        )
        if (!r.ok) throw Error('Unknown repository')
        set(await r.json())
        return
      }
      const r = await fetch('/api/onboard/dry-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo: repo.trim() }),
      })
      if (!r.ok) throw Error('Check unavailable')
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
      if (count !== 5) throw Error('Incomplete check')
    } catch {
      fail(
        info
          ? 'Check incomplete'
          : 'Use a GitHub HTTPS URL or reviewed checkout key.',
      )
    } finally {
      wait(false)
    }
  }
  return (
    <dialog ref={dialog} aria-label="Repository">
      <h2>Add repository</h2>
      <svg
        className="schema"
        viewBox="0 0 360 80"
        role="img"
        aria-label="Repository, inspection, verified release"
      >
        <g stroke="currentColor" fill="none">
          <path stroke="var(--control-line)" d="M65 28h99m32 0h99" />
          <path d={onboardBlueprint} />
          <path stroke="var(--positive)" d="m302 27 6 6 10-11" />
        </g>
        <g textAnchor="middle" fontSize="12" fill="var(--secondary-foreground)">
          <text x="50" y="65">
            Repository
          </text>
          <text x="180" y="65">
            Inspection
          </text>
          <text x="310" y="65">
            Verified release
          </text>
        </g>
      </svg>
      <form className="onboard" onSubmit={submit}>
        <label htmlFor="repo">Repository URL</label>
        <input
          id="repo"
          required
          disabled={busy}

          placeholder="https://github.com/kanboard/kanboard"
          value={repo}
          onChange={(e) => {
            edit(e.target.value)
            set(null)
            update([])
            fail('')
          }}
        />
        {info && (
          <>
            <p>
              {stack(info.stack) || 'Unknown stack'} ·{' '}
              {info.license || 'Unknown license'}
            </p>
            <p>
              Spend Governor · ${info.budget.remainingUsd.toFixed(4)} available
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {busy && (
          <LoadingScreen
            title={info ? 'Checking repository' : 'Inspecting repository'}
          />
        )}
        <div aria-live="polite">
          {steps.map((s, i) => (
            <p key={s.stage}>
              {i + 1} / 5 ·{' '}
              {i === 4
                ? s.eligible
                  ? 'Eligible'
                  : 'Review required'
                : s.stage}
            </p>
          ))}
        </div>
        <div className="actions">
          <button
            type="button"
            className="outline"
            onClick={() => dialog.current.close()}
          >
            Close
          </button>
          <button className="primary" disabled={busy}>
            {info ? 'Run check' : 'Inspect'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
