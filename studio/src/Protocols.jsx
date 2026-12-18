import React, { useState } from 'react'
import { useEvidence } from './Portfolio'
import Scene from './Scene.jsx'
export function Copy({ value }) {
  const [status, set] = useState('Copy')
  return (
    <button
      className="outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set('Copied')
        } catch {
          set('Copy failed')
        }
        setTimeout(() => set('Copy'), 1800)
      }}
    >
      {status}
    </button>
  )
}
export default function Protocols({ state }) {
  const d = useEvidence('/api/protocols'),
    kit = useEvidence('/api/pr-kit')
  const [file, select] = useState('PR_DESCRIPTION.md'),
    [tool, pick] = useState('fleet_overview'),
    [protocol, change] = useState('MCP'),
    [output, show] = useState(),
    [busy, wait] = useState(false),
    [url, edit] = useState('')
  if (!d)
    return (
      <p role="status">
        {d === null ? 'Protocols unavailable' : 'Loading protocols…'}
      </p>
    )
  const required = d.mcp.tools.find((t) => t.name === tool).inputSchema.required
  async function run(e) {
    e.preventDefault()
    wait(true)
    const args = required.includes('url')
      ? { url }
      : required.includes('application')
        ? { application: state.title.toLowerCase() }
        : {}
    const data = { name: tool, arguments: args },
      mcp = protocol === 'MCP'
    try {
      const r = await fetch(mcp ? '/mcp' : '/a2a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: crypto.randomUUID(),
          jsonrpc: '2.0',
          method: mcp ? 'tools/call' : 'tasks/send',
          params: mcp
            ? data
            : { message: { role: 'user', parts: [{ type: 'data', data }] } },
        }),
      })
      const { result, error } = await r.json()
      show(
        error ||
          (result.isError
            ? result.content
            : mcp
              ? {
                  receipt: result._meta.receipt,
                  response: result.structuredContent,
                }
              : {
                  id: result.id,
                  status: result.status,
                  response: result.artifacts[0].parts[1].data,
                }),
      )
    } catch {
      show('Request failed')
    } finally {
      wait(false)
    }
  }
  const names = Object.keys(d).filter((k) => k !== 'configs')
  return (
    <div className="portfolio">
      <Scene
        id="protocolsVerdict"
        question="How do other agents and tools connect?"
        verdict={
          <>
            <em>{names.length} open protocols</em> describe the same verified
            tools.
          </>
        }
        beats={[
          {
            kind: 'platform',
            text: 'MCP, A2A, WebMCP, WWAW and OpenAPI 3.1 all point at this release.',
          },
          {
            kind: 'resolution',
            text: 'Try a tool below, then export the PR ZIP to hand the integration to engineering.',
          },
        ]}
      />
      <section className="axes protocols">
        {[
          ['WebMCP', d.webmcp.module],
          ['WWAW', d.wwaw],
          ['MCP', d.mcp.url],
          ['A2A', d.a2a.url],
          ['OpenAPI 3.1', d.openapi],
        ].map(([k, url]) => (
          <div key={k}>
            <h2>{k}</h2>
            <code>{new URL(url).pathname}</code>
          </div>
        ))}
      </section>
      <section className="split configs">
        {[
          ['Claude', JSON.stringify(d.configs.claudeDesktop, null, 2)],
          ['Cursor', JSON.stringify(d.configs.cursor, null, 2)],
          ['Codex', d.configs.codex],
        ].map(([k, v]) => (
          <div key={k}>
            <div className="spread">
              <h2>{k}</h2>
              <Copy value={v} />
            </div>
            <pre>{v}</pre>
          </div>
        ))}
      </section>
      <section className="box">
        <div className="spread">
          <h2>Tool runner</h2>
          <small>{state.title} · JSON-RPC 2.0</small>
        </div>
        <form className="runner" onSubmit={run}>
          <select
            disabled={busy}
            aria-label="Protocol"
            value={protocol}
            onChange={(e) => {
              change(e.target.value)
              show(null)
            }}
          >
            <option>MCP</option>
            <option>A2A</option>
          </select>
          <select
            disabled={busy}
            aria-label="Tool"
            value={tool}
            onChange={(e) => {
              pick(e.target.value)
              show(null)
            }}
          >
            {d.mcp.tools.map((t) => (
              <option key={t.name}>{t.name}</option>
            ))}
          </select>
          {required.includes('url') && (
            <input
              type="url"
              required
              aria-label="Public URL"
              placeholder="https://agentsready.dev"
              value={url}
              onChange={(e) => edit(e.target.value)}
            />
          )}
          <button disabled={busy} className="primary">
            {busy ? 'Running…' : 'Run tool'}
          </button>
        </form>
        {output && (
          <pre
            className="response"
            role="region"
            tabIndex={0}
            aria-label="Response"
          >
            {JSON.stringify(output, null, 2)}
          </pre>
        )}
      </section>
      <section className="box">
        <div className="spread">
          <h2>Pull request files</h2>
          <small>{state.title} · GitHub Actions</small>
        </div>
        {kit ? (
          <>
            <div className="filters">
              {[
                'PR_DESCRIPTION.md',
                '.github/workflows/openagenticweb-verify.yml',
                'conversion.patch',
              ].map((k) => (
                <button
                  key={k}
                  aria-pressed={k === file}
                  onClick={() => select(k)}
                >
                  {k}
                </button>
              ))}
            </div>
            <pre role="region" tabIndex={0} aria-label={file}>
              {kit.files[file]}
            </pre>
          </>
        ) : (
          <p>{kit === null ? 'Kit unavailable' : 'Loading kit…'}</p>
        )}
      </section>
    </div>
  )
}
