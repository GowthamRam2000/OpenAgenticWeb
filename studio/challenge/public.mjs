if (!process.env.PUBLIC_ORIGIN || !process.env.PEER_ORIGIN)
  throw Error('Supply PUBLIC_ORIGIN and PEER_ORIGIN')
await import('./build.mjs')
await import('./peer-build.mjs')
