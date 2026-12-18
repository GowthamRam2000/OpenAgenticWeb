import { telemetry, nodeLabel } from '../challenge/site/telemetry.js'
import React, { useState, useRef, useEffect } from 'react'
import { useEvidence } from './Portfolio'
import Scene from './Scene.jsx'
const descriptions = {
  MCP: 'Lets model clients request tools from Studio.',
  A2A: 'Accepts tasks from other agents.',
  WebMCP: 'Exposes browser tools to the current page.',
  'OpenAgenticWeb Hub': 'Connects entry points to the release review team.',
  coordinator: 'Routes questions to a specialist or an approved peer.',
  coverage_auditor: 'Checks workflow access and identifies pilot candidates.',
  readiness_architect: 'Checks discoverability and recommends fixes.',
  outcome_analyst: 'Compares trials and models pilot savings.',
  'Approval gate': 'Requires human approval before issuing a public charter.',
  governance_verifier:
    'Checks release integrity and access boundaries independently.',
  kanboard_peer: 'Checks board evidence and user permissions.',
  datasette_peer: 'Checks read access to published data.',
  retailcheck_peer: 'Checks evidence for checkout workflows.',
}
export default function Federation() {
  const d = useEvidence('/api/federation'),
    [selected, set] = useState('governance_verifier')
  const stage = useRef(),
    play = useRef(),
    status = useRef()
  useEffect(() => {
    if (!d) return
    const { ms, chainLength } = d.benchmark.parallel
    return telemetry(
      stage.current,
      play.current,
      status.current,
      ms,
      chainLength,
    )
  }, [d])
  if (!d)
    return (
      <p role="status">
        {d === null ? 'Federation unavailable' : 'Loading topology…'}
      </p>
    )
  const { sequential: s, parallel: p } = d.benchmark
  const clients = Object.entries(d.entryPoints).map(([k, url]) => ({
    name: k === 'webmcp' ? 'WebMCP' : k.toUpperCase(),
    origin: new URL(url).origin,
    actions: [new URL(url).pathname],
  }))
  const hub = [
    { name: 'OpenAgenticWeb Hub', actions: d.agents.map((a) => a.name) },
    ...d.agents.map((a) => ({ ...a, actions: a.tools })),
    { name: 'Approval gate', actions: ['issue_pilot_charter'] },
  ]
  const node =
    [...clients, ...hub, ...d.peers].find((n) => n.name === selected) || hub[0]
  const peer = d.peers.includes(node)
  const consent = d.consent.perOrigin
    ? 'Per-site permission'
    : 'Shared permission'
  function draw(n, x, y, w) {
    return (
      <g
        className={
          'vertex ' +
          (x === 550 ? 'peer' : n.name === 'coordinator' ? 'coordinator' : '')
        }
        data-route={
          x === 550
            ? 'out' + n.name
            : x === 5
              ? 'in' + n.name
              : hub.indexOf(n) < 2
                ? 'hub'
                : 'local' + n.name
        }
        key={n.name}
        transform={'translate(' + x + ' ' + y + ')'}
        role="button"
        tabIndex={0}
        aria-label={nodeLabel(n.name)}
        aria-pressed={node === n}
        onClick={() => set(n.name)}
        onKeyDown={(e) => {
          if (['Enter', ' '].includes(e.key)) {
            e.preventDefault()
            set(n.name)
          }
        }}
      >
        <rect width={w} height="38" rx="7" />
        <text x={w / 2} y="24" textAnchor="middle">
          {nodeLabel(n.name)}
        </text>
      </g>
    )
  }
  const { parallel, sequential } = d.benchmark
  return (
    <div className="portfolio">
      <Scene
        id="federationVerdict"
        question="Can someone else double-check the work?"
        verdict={
          <>
            {d.peers.length} independent checkers sent back{' '}
            <em>{parallel.chainLength} checked answers.</em>
          </>
        }
        note="Measured once each way, on this computer."
        beats={[
          {
            kind: 'platform',
            text: 'Each checker is a separate website. It only does the jobs it lists.',
          },
          {
            kind: 'tilt',
            text:
              'Asking all of them at once took ' +
              parallel.ms +
              ' ms instead of ' +
              sequential.ms +
              ' ms one by one. ' +
              (parallel.leaks === 0
                ? 'No data leaked between them.'
                : parallel.leaks + ' leaks found.'),
          },
          {
            kind: 'resolution',
            text: 'Use Run replay, then pick any checker for its answer.',
          },
        ]}
      />
      <section className="map">
        <div>
          <div className="spread">
            <h2>Checkers</h2>
            <div className="actions">
              <small ref={status} role="status">
                {p.ms} ms all at once
              </small>
              <button className="outline" ref={play}>
                Run replay
              </button>
            </div>
          </div>
          <svg
            ref={stage}
            className="stage"
            viewBox="0 0 760 360"
            aria-label="Federation topology"
            role="group"
          >
            <rect
              x="221"
              y="14"
              width="240"
              height="330"
              rx="14"
              fill="var(--tint)"
            />
            {clients.map((n, i) => {
              const y = 93 + i * 85
              const path = 'M135 ' + y + ' C190 ' + y + ' 175 101 235 101'
              return (
                <g key={n.name} data-route={'in' + n.name}>
                  <path d={path} stroke="var(--action)" fill="none" />
                  {i === 0 && (
                    <path
                      d={path}
                      className="signal incoming"
                      pathLength="100"
                    />
                  )}
                </g>
              )
            })}
            {d.peers.map((n, i) => {
              const y = 60 + i * 80
              const path = 'M447 101 C495 101 474 ' + y + ' 520 ' + y
              return (
                <g key={n.name} data-route={'out' + n.name}>
                  <path
                    d={path + ' H550'}
                    stroke="var(--draft-bar)"
                    fill="none"
                  />
                  <path d={path} className="signal outgoing" pathLength="100" />
                  <path
                    d={'M520 ' + y + ' H550'}
                    className="signal finalLeg"
                    pathLength="100"
                  />
                  <g transform={'translate(520 ' + (60 + i * 80) + ')'}>
                    <path
                      className="shield"
                      d="M0 -11L10 -7V0Q10 7 0 12Q-10 7 -10 0V-7Z"
                      fill="var(--success-fill)"
                      stroke="var(--success)"
                    />
                    <path
                      className="tick"
                      d="M-4 0L-1 3 5 -4"
                      stroke="var(--success)"
                      fill="none"
                    />
                  </g>
                </g>
              )
            })}
            {clients.map((n, i) => draw(n, 5, 74 + i * 85, 130))}
            {hub.map((n, i) => draw(n, 235, 30 + i * 52, 212))}
            {d.peers.map((n, i) => draw(n, 550, 41 + i * 80, 205))}
          </svg>
        </div>
        <div className="inspector">
          <h2>Selected</h2>
          <h3>{nodeLabel(node.name)}</h3>
          <p>{descriptions[node.name]}</p>
          <small>Checked answers</small>
          <p>
            {peer
              ? node.receipts
                ? node.receipts + ' checked answers'
                : 'No checked answers yet'
              : 'Runs on this computer · ' +
                p.chainLength +
                ' checked answers in this run'}
          </p>
          <small>Web address</small>
          <p>{node.origin || d.origin}</p>
          <small>Jobs</small>
          {node.actions.map((a) => (
            <code key={a}>{a}</code>
          ))}
          <small>Permission</small>
          <p>
            {node.name === 'Approval gate'
              ? 'Approval per pilot'
              : consent}{' '}
            · Private fields require opt-in
          </p>
        </div>
      </section>
      <section className="box">
        <div className="spread">
          <h2>Speed</h2>
          <span className="pill">
            {(s.ms / p.ms).toFixed(1)}× · {p.chainLength} checked answers ·{' '}
            {p.leaks} leaks
          </span>
        </div>
        {[s, p].map((v, i) => (
          <div className="latency" key={i}>
            {i ? 'All at once' : 'One by one'}
            <div className="track">
              <i style={{ width: (v.ms / Math.max(s.ms, p.ms)) * 100 + '%' }} />
            </div>
            <b>{v.ms} ms</b>
          </div>
        ))}
      </section>
      <section className="box peerMatrix">
        <h2>All checkers</h2>
        <table aria-label="Peer origins and receipts">
          <thead>
            <tr>
              {['Checker', 'Web address', 'Jobs', 'Permission', 'Checked answers'].map(
                (label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {d.peers.map((n) => (
              <tr key={n.name}>
                <th scope="row">{nodeLabel(n.name)}</th>
                <td>{n.origin}</td>
                <td>{n.actions.join(', ')}</td>
                <td>{consent}</td>
                <td>{n.receipts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
