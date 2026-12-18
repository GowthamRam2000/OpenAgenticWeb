import { Copy } from './Protocols.jsx'
import React from 'react'
import { sealPath } from './generated/seals.js'

export function ProofSeal({ digest, full = false }) {
  return (
    <span className="proofSeal" title={'SHA-256 ' + digest}>
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
      >
        <path d={sealPath(digest)} />
      </svg>
      <code>{full ? digest : digest.slice(0, 12)}</code>
    </span>
  )
}

export function Provenance({ digest, label }) {
  return (
    <div className="provenance">
      <div className="spread">
        {label} · SHA-256 <Copy value={digest} />
      </div>
      <ProofSeal digest={digest} full />
    </div>
  )
}

export function ReleaseProofs({ state }) {
  return (
    <>
      <Provenance
        label={state.pending ? 'Candidate' : 'Current release'}
        digest={state.digest}
      />
      {state.history
        .filter((v) => v.digest !== state.digest)
        .map((v) => (
          <Provenance
            key={v.digest}
            label={v.active ? 'Active release' : 'Previous release'}
            digest={v.digest}
          />
        ))}
    </>
  )
}
