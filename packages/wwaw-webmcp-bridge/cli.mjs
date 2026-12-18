#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { generateWWAWArtifacts, validateManifestBundle } from './index.mjs'
const [cmd, path, flag, out] = process.argv.slice(2)
const read = (p) => JSON.parse(readFileSync(p))
if (cmd === 'emit' && flag === '--out' && out) {
  for (const [file, value] of Object.entries(
    generateWWAWArtifacts(read(path)),
  )) {
    const dest = join(out, file)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(
      dest,
      typeof value === 'string' ? value : JSON.stringify(value, null, 2),
    )
  }
  copyFileSync(new URL('./index.mjs', import.meta.url), join(out, 'bridge.mjs'))
} else if (cmd === 'check' && path) {
  const manifest = read(join(path, 'agent-manifest.json')),
    file = manifest.networks[0].hocon
  if (!/^\.\/\w+\.network\.json$/.test(file))
    throw Error('Invalid network path')
  validateManifestBundle({
    manifest,
    links: read(join(path, 'links.json')),
    network: read(join(path, file)),
  })
  console.log('Valid bundle')
} else throw Error('emit <manifest.json> --out <dir> | check <dir>')
