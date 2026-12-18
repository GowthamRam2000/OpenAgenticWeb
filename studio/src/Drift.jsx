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
        question="What happens when an app's page changes?"
        verdict={
          <>
            A page change broke one job.{' '}
            <em>It was fixed in {d.mttrSeconds.toFixed(2)} s.</em>
          </>
        }
        note={
          <>
            {d.app} renamed one part of its checkout page. Measured once, on a
            test copy of the app.
          </>
        }
        beats={[
          {
            kind: 'platform',
            text:
              'Before the change, ' +
              d.baselinePassed +
              ' of ' +
              tools +
              ' jobs worked.',
          },
          {
            kind: 'tilt',
            text:
              'After the change, the AI refused the broken job instead of guessing. ' +
              d.stages.broken.passed +
              ' of ' +
              toolCount(d.stages.broken) +
              ' still worked.',
          },
          {
            kind: 'resolution',
            text:
              'The AI wrote a fix in ' +
              d.repairSeconds.toFixed(2) +
              ' s, and ' +
              d.repairedPassed +
              ' of ' +
              toolCount(d.stages.repaired) +
              ' work again. ' +
              (d.unchangedState
                ? 'The test data did not change. Run the test again before you approve the fix.'
                : 'Check the test data before you approve the fix.'),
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
          {playing ? 'Stop' : reduced ? 'Next step' : 'Replay'}
        </button>
        <span role="status" className={stage === 3 ? 'pill' : ''}>
          {
            [
              'Before · ' + d.baselinePassed + ' of ' + tools + ' work',
              'Page change',
              'AI fix',
              d.repairedPassed +
                ' of ' +
                tools +
                ' work again · fixed in ' +
                d.mttrSeconds.toFixed(2) +
                ' s',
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
          ['Before', d.baselinePassed + '/' + tools, 'All jobs work'],
          [
            'Break',
            d.stages.broken.passed + '/' + toolCount(d.stages.broken),
            (d.detectMs / 1000).toFixed(2) + ' s',
          ],
          [
            'AI fix',
            d.repairSeconds.toFixed(2) + ' s',
            '$' + d.costUsd.toFixed(2),
          ],
          [
            'Recovery',
            d.repairedPassed + '/' + toolCount(d.stages.repaired),
            d.mttrSeconds.toFixed(2) + ' s in all',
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
          ['App change', d.upstreamDiff],
          ['AI fix', d.repairDiff],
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
        <summary>Technical details</summary>
        <Provenance label="Original patch" digest={d.originalPatchSha256} />
        <Provenance label="Repaired patch" digest={d.repairedPatchSha256} />
      </details>
    </div>
  )
}
