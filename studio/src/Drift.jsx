import { LoadingScreen } from './LoadingScreen'
import { Provenance } from './ProofSeal.jsx'
import React, { useEffect, useState } from 'react'
import { useEvidence } from './Portfolio'
import Scene from './Scene.jsx'
// Tools checked in one stage: those that returned evidence plus those declined.
export const toolCount = (stage) =>
  Object.keys(stage.evidence ?? {}).length +
  Object.keys(stage.denials ?? {}).length
function dedent(diff) {
  const lines = diff.replaceAll('\r', '').trimEnd().split('\n')
  const start = lines.findIndex((line) => line.startsWith('@@')) + 1
  const body = lines.slice(start)
  const indent = Math.min(
    ...body
      // A flush-left closing tag belongs to the preceding section.
      .filter((line) => /^.\s+\S/.test(line))
      .map((line) => line.slice(1).match(/^\s*/)[0].length),
  )
  return [
    ...lines.slice(0, start),
    ...body.map(
      (line) =>
        line.slice(0, 1) +
        line.slice(1).replace(/^\s*/, (spaces) => spaces.slice(indent)),
    ),
  ]
}
export default function Drift({ replay }) {
  const d = useEvidence('/api/drift')
  const [reduced, reduce] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    function sync() {
      reduce(media.matches)
      setPlaying(false)
    }
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  const [stage, seek] = useState(3)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      if (stage === 2) setPlaying(false)
      seek(stage + 1)
    }, 950)
    return () => clearTimeout(timer)
  }, [playing, stage])
  if (replay === 'Checking…')
    return <LoadingScreen title="Replaying drift check" />
  if (!d)
    return (
      <p role="status">
        {d === null ? 'Drift unavailable' : 'Loading evidence…'}
      </p>
    )
  const tools = toolCount(d.stages.baseline)
  return (
    <div className="portfolio">
      <Scene
        id="driftVerdict"
        question="What happens when the application changes under an agent?"
        verdict={
          <>
            A page change broke one read.{' '}
            <em>Recovered in {d.mttrSeconds.toFixed(2)} s.</em>
          </>
        }
        note={
          <>
            {d.app} renamed <code>section.bill-summary</code> to{' '}
            <code>section.checkout-totals</code>. One local run, observed
            recovery time.
          </>
        }
        beats={[
          {
            kind: 'platform',
            text:
              d.baselinePassed +
              '/' +
              tools +
              ' agent tools passed on the original page.',
          },
          {
            kind: 'tilt',
            text:
              'After the change, the bill summary read was declined: ' +
              d.stages.broken.passed +
              '/' +
              toolCount(d.stages.broken) +
              ' passed. The agent refused instead of guessing.',
          },
          {
            kind: 'resolution',
            text:
              'Codex wrote the fix in ' +
              d.repairSeconds.toFixed(2) +
              ' s and ' +
              d.repairedPassed +
              '/' +
              toolCount(d.stages.repaired) +
              ' passed again. ' +
              (d.unchangedState
                ? 'Records unchanged. Replay the check before you approve.'
                : 'Check record changes before you approve.'),
          },
        ]}
      />
      <div className="spread">
        <button
          className="outline"
          onClick={() => {
            if (playing) {
              setPlaying(false)
              return
            }
            if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
              seek((stage + 1) % 4)
              return
            }
            seek(0)
            setPlaying(true)
          }}
        >
          {playing ? 'Stop replay' : reduced ? 'Next change' : 'Replay changes'}
        </button>
        <span role="status" className={stage === 3 ? 'pill' : ''}>
          {
            [
              'Baseline · ' + d.baselinePassed + '/' + tools,
              'section.bill-summary to section.checkout-totals',
              'One selector repaired',
              d.repairedPassed +
                '/6 Verified · ' +
                d.mttrSeconds.toFixed(2) +
                ' s total recovery',
            ][stage]
          }
        </span>
        <span role="status">{replay}</span>
      </div>
      <section
        className="axes stages"
        style={{ '--progress': (stage + 1) * 25 + '%' }}
        onKeyDown={(e) => {
          const buttons = e.currentTarget.querySelectorAll('button')
          const i = Array.from(buttons).indexOf(e.target)
          const target = {
            ArrowLeft: Math.max(0, i - 1),
            ArrowRight: Math.min(3, i + 1),
            Home: 0,
            End: 3,
          }[e.key]
          if (typeof target !== 'number') return
          e.preventDefault()
          setPlaying(false)
          seek(target)
          buttons[target].focus()
        }}
      >
        {[
          ['Baseline', d.baselinePassed + '/' + tools, 'WebMCP'],
          [
            'Break',
            d.stages.broken.passed + '/' + toolCount(d.stages.broken),
            (d.detectMs / 1000).toFixed(2) + ' s',
          ],
          [
            'Repair',
            d.repairSeconds.toFixed(2) + ' s',
            '$' + d.costUsd.toFixed(2),
          ],
          [
            'Verified',
            d.repairedPassed + '/' + toolCount(d.stages.repaired),
            d.mttrSeconds.toFixed(2) + ' s total recovery',
          ],
        ].map(([k, v, desc], index) => (
          <div key={k}>
            <button
              aria-pressed={stage === index}
              onClick={() => {
                setPlaying(false)
                seek(index)
              }}
            >
              {k}
              <b>{v}</b>
              <small>{desc}</small>
            </button>
          </div>
        ))}
      </section>
      <section className="split diffs">
        {[
          ['Upstream change', d.upstreamDiff],
          ['Selector repair', d.repairDiff],
        ].map(([title, diff], index) => (
          <div key={title} className={stage === index + 1 ? 'spotlight' : ''}>
            <h2>{title}</h2>
            <pre tabIndex={0} role="region" aria-label={title}>
              {dedent(diff).map((line, i) => (
                <span
                  key={i}
                  data-edit={/^[+-].*(bill-summary|checkout-totals)/.test(line)}
                  className={
                    line.startsWith('+')
                      ? 'add'
                      : line.startsWith('-')
                        ? 'del'
                        : ''
                  }
                >
                  {line + '\n'}
                </span>
              ))}
            </pre>
          </div>
        ))}
      </section>
      <details className="patchReview">
        <summary>Patch provenance</summary>
        <Provenance label="Original patch" digest={d.originalPatchSha256} />
        <Provenance label="Repaired patch" digest={d.repairedPatchSha256} />
      </details>
    </div>
  )
}
