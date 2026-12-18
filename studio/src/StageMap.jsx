import { useState } from 'react'
import { stage } from './generated/stage.js'

export const trust = {
  read: { name: 'Agent reads', hint: 'Answers from what is on screen' },
  draft: { name: 'Agent drafts', hint: 'Fills a field, a person submits' },
  manual: { name: 'People only', hint: 'No agent tool' },
}
const order = ['read', 'draft', 'manual']

// Seats come from the sealed release inventories (C++ build). Live counts come
// from the active release, so a newer activation is reported instead of hidden.
export default function StageMap({ apps, focus, onPick, caption = true }) {
  const [hover, setHover] = useState(null)
  const seats = focus
    ? stage.seats.filter((s) => s.app === focus)
    : stage.seats
  const counts = Object.fromEntries(
    order.map((k) => [k, seats.filter((s) => s.effect === k).length]),
  )
  const live = apps?.filter((a) => !focus || a.title === focus)
  const drifted = live?.some((a) =>
    order.some(
      (k) =>
        a.active?.[k] !==
        stage.seats.filter((s) => s.app === a.title && s.effect === k).length,
    ),
  )
  const label =
    (focus ? focus + ': ' : 'All applications: ') +
    order.map((k) => counts[k] + ' ' + trust[k].name.toLowerCase()).join(', ')
  const [cx, cy] = stage.centre
  return (
    <figure className="stageMap">
      <svg
        viewBox={stage.viewBox}
        role={onPick ? 'group' : 'img'}
        aria-label={label}
      >
        {stage.apps.map((a) => {
          const dim = focus && a.title !== focus
          const wedge = (
            <path
              className={'wedge' + (dim ? ' dim' : '')}
              d={a.d}
              aria-hidden="true"
            />
          )
          return (
            <g key={a.title}>
              {onPick && !dim ? (
                <a
                  href={'#' + a.title}
                  onClick={(e) => {
                    e.preventDefault()
                    onPick(a.title)
                  }}
                  aria-label={'Open ' + a.title}
                >
                  {wedge}
                </a>
              ) : (
                wedge
              )}
              <text
                className={'appName' + (dim ? ' dim' : '')}
                x={a.label[0]}
                y={a.label[1]}
                textAnchor={
                  a.label[0] < cx - 40
                    ? 'start'
                    : a.label[0] > cx + 40
                      ? 'end'
                      : 'middle'
                }
              >
                {a.title}
              </text>
            </g>
          )
        })}
        {stage.rings.map((r) => (
          <g key={r.effect} className={'ring ' + r.effect} aria-hidden="true">
            <path d={r.d} />
          </g>
        ))}
        <path
          className="apron"
          d={`M${cx - 78} ${cy}A78 78 0 0 1 ${cx + 78} ${cy}Z`}
          aria-hidden="true"
        />
        <text className="apronLabel" x={cx} y={cy - 30} textAnchor="middle">
          {focus || 'Your applications'}
        </text>
        <text className="apronSub" x={cx} y={cy - 12} textAnchor="middle">
          closer = agent does more
        </text>
        {stage.seats.map((s, i) => {
          const dim = focus && s.app !== focus
          const on = hover === s
          return (
            <circle
              key={s.app + s.label}
              className={
                'seat ' + s.effect + (dim ? ' dim' : '') + (on ? ' on' : '')
              }
              style={{ '--i': i }}
              cx={s.x}
              cy={s.y}
              r={on ? 9.5 : 7.5}
              onPointerEnter={() => !dim && setHover(s)}
              onPointerLeave={() => setHover(null)}
            >
              <title>
                {s.app + ' · ' + s.label + ' · ' + trust[s.effect].name}
              </title>
            </circle>
          )
        })}
      </svg>
      {caption && (
        <figcaption>
          <ul className="stageLegend">
            {order.map((k) => (
              <li key={k} className={k}>
                <i aria-hidden="true" />
                <b>{counts[k]}</b>
                <span>
                  {trust[k].name}
                  <small>{trust[k].hint}</small>
                </span>
              </li>
            ))}
          </ul>
          <p className="seatFocus" aria-live="polite">
            {hover
              ? hover.app + ' · ' + hover.label + ' · ' + trust[hover.effect].name
              : 'Each dot is one workflow. Point at a dot to name it.'}
          </p>
          {drifted && (
            <p className="seatFocus">
              Dots show the sealed releases. The active release has different
              counts; see the table below.
            </p>
          )}
        </figcaption>
      )}
    </figure>
  )
}
