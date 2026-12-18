import { stage } from './generated/stage.js'

// Every screen opens the same way: the question it answers, the plain answer,
// then three beats. What holds is the routine, what changed is the exception,
// and your move is the decision that stays with the reviewer.
const beatNames = {
  platform: 'What holds',
  tilt: 'What changed',
  resolution: 'Your move',
}

export function Beat({ kind, children, action }) {
  return (
    <li className={'beat ' + kind}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d={stage.beats[kind]} />
      </svg>
      <div>
        <span>{beatNames[kind]}</span>
        <p>{children}</p>
        {action}
      </div>
    </li>
  )
}

export default function Scene({
  question,
  verdict,
  note,
  beats,
  art,
  id,
  embedded,
}) {
  return (
    <section
      className={
        'scene' + (art ? ' withArt' : '') + (embedded ? ' embeddedScene' : '')
      }
      aria-labelledby={id}
    >
      <div className="sceneText">
        <span className="question">{question}</span>
        <h2 id={id} className="verdict">
          {verdict}
        </h2>
        {note && <p className="sceneNote">{note}</p>}
        {beats && (
          <ol className="beats">
            {beats.filter(Boolean).map((b) => (
              <Beat key={b.kind} kind={b.kind} action={b.action}>
                {b.text}
              </Beat>
            ))}
          </ol>
        )}
      </div>
      {art && <div className="sceneArt">{art}</div>}
    </section>
  )
}
