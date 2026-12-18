// Drift replay over real upstream history. Measurement only: no repair, no model call.
//   node tests/drift-history.mjs [--fetch] [--plan] [--limit 200] [--only <owner/repo>]
// Clones public history into runs/drift-history/ (ignored), replays each selected
// UI-touching commit onto the pinned release in a child process per application,
// and writes reports/drift-history.json. Child results are resumable.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { releases, studio } from '../guard/jobs.mjs'

const base = studio + 'runs/drift-history/'
const args = process.argv.slice(2)
const option = (name, fallback) => {
  const i = args.indexOf(name)
  return i < 0 ? fallback : args[i + 1]
}
const limit = Number(option('--limit', 200))
const slug = (repo) => repo.replace('/', '__')
const save = (path, value) => {
  writeFileSync(path + '.tmp', JSON.stringify(value, null, 2) + '\n')
  renameSync(path + '.tmp', path)
}
const load = (path, fallback) =>
  existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback

function git(mirror, ...rest) {
  return execFileSync('git', ['-C', mirror, ...rest], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })
}

export function mirror(repo, fetch = false) {
  const path = base + repo.split('/')[1] + '.git'
  mkdirSync(base, { recursive: true })
  if (!existsSync(path))
    execFileSync('git', [
      'clone',
      '--bare',
      '--filter=blob:none',
      '--quiet',
      'https://github.com/' + repo + '.git',
      path,
    ])
  else if (fetch)
    git(path, 'fetch', '--quiet', 'origin', '+refs/heads/*:refs/heads/*')
  return path
}

// Paths whose changes can alter what a tool reads: markup and styling in scope plus
// each tool's own source file. The converted asset itself is left out.
export const replayPaths = (app) =>
  [...new Set([...app.ui, ...app.jobs.map((j) => j.source)])]
    .filter((p) => p !== app.asset)
    .sort()

// Window: first every UI commit on the default branch that the pin does not contain,
// oldest first (upstream changes a pilot would take on next), applied forward. When
// fewer than the limit exist, the remainder comes from the pin's own history, newest
// first, reverse-applied (reverting a past change on top of the pin). Root commits
// are skipped because reverting an import deletes the application.
export function plan(app, path) {
  const paths = replayPaths(app)
  const branch = git(path, 'symbolic-ref', '--short', 'HEAD').trim()
  git(path, 'cat-file', '-e', app.revision + '^{commit}')
  const list = (...rest) =>
    git(
      path,
      'log',
      '--no-merges',
      '--format=%H%x09%P%x09%cI%x09%s',
      ...rest,
      '--',
      ...paths,
    )
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [sha, parents, date, subject] = line.split('\t')
        return { sha, root: !parents, date, subject }
      })
  const forward = list('--reverse', branch, '^' + app.revision)
  const past = list(app.revision)
  const roots = past.filter((c) => c.root)
  const selected = [
    ...forward.slice(0, limit).map((c) => ({ ...c, direction: 'forward' })),
    ...past
      .filter((c) => !c.root)
      .slice(0, Math.max(0, limit - forward.length))
      .map((c) => ({ ...c, direction: 'reverse' })),
  ]
  return {
    repo: app.repo,
    profilePath: app.profilePath,
    revision: app.revision,
    branch,
    branchHead: git(path, 'rev-parse', branch).trim(),
    mergeBase: git(path, 'merge-base', branch, app.revision).trim(),
    paths,
    available: {
      forward: forward.length,
      reverse: past.length - roots.length,
      skippedRootImports: roots.map((c) => c.sha),
    },
    selected: selected.map(({ root, ...c }) => c),
  }
}

export const uiDiff = (path, sha, paths) =>
  git(
    path,
    'diff',
    '--no-color',
    '--no-ext-diff',
    '--binary',
    sha + '^',
    sha,
    '--',
    ...paths,
  )

function outcome(r) {
  if (!r.applied) return 'not applicable'
  if (r.tools.ok && r.plain.ok) return 'clean'
  if (r.tools.failure === 'app did not start') return 'app did not start'
  if (r.tools.broken.length) return 'tool break'
  if (!r.tools.ok) return 'unclassified failure'
  return 'plain test only'
}

// Child: one application per process, because project.mjs binds one profile.
async function child(repo) {
  const file = base + slug(repo)
  const work = load(file + '.plan.json')
  assert(work && work.repo === repo)
  const drift = await import('../server/drift.mjs')
  const { getSummary } = await import('../server/budget.mjs')
  const spentBefore = getSummary().spentUsd
  const path = mirror(repo)
  if (args.includes('--plan')) {
    const applies = {}
    for (const c of work.selected) {
      const diff = uiDiff(path, c.sha, work.paths)
      applies[c.sha] = drift.applyCheck(diff, c.direction === 'reverse')
      console.error(repo, c.sha.slice(0, 8), c.direction, applies[c.sha])
    }
    const n = Object.values(applies).filter((v) => v === 'clean').length
    save(file + '.applies.json', applies)
    console.error(repo, 'selected', work.selected.length, 'apply cleanly', n)
    return
  }
  const results = load(file + '.results.json', { commits: {} })
  const copy = drift.releaseCopy()
  try {
    // Positive control: the saved RetailCheck change that broke one tool before.
    if (repo === 'Vigneshwaran-NM/retail-checkout-system' && !results.control) {
      const saved = JSON.parse(
        readFileSync(studio + 'reports/drift-repair.json', 'utf8'),
      )
      results.control = {
        source: 'reports/drift-repair.json upstreamDiff',
        ...(await drift.replayChange(saved.upstreamDiff, { copy })),
      }
      save(file + '.results.json', results)
    }
    if (!results.baseline) {
      const tools = await drift.toolCheck(copy.dir, copy.active, () => {})
      const plain = await drift.plainCheck(copy.dir, () => {})
      results.baseline = { tools, plain }
      save(file + '.results.json', results)
    }
    assert(
      results.baseline.tools.ok && results.baseline.plain.ok,
      'Baseline must pass before replay',
    )
    for (const [i, c] of work.selected.entries()) {
      if (results.commits[c.sha]) continue
      const diff = uiDiff(path, c.sha, work.paths)
      const reverse = c.direction === 'reverse'
      const files = [...diff.matchAll(/^diff --git a\/(\S+) b\//gm)].map(
        (m) => m[1],
      )
      let r
      {
        r = await drift.replayChange(diff, { reverse, copy })
        // Confirm any failing release check once, so a flaky run is not counted.
        if (r.applied && !r.tools.ok) {
          const again = await drift.toolCheck(
            copy.dir,
            copy.active,
            drift.mutation(diff, reverse),
          )
          r.tools.recheck = {
            ok: again.ok,
            broken: again.broken,
            error: again.error ?? null,
          }
          r.tools.confirmed =
            !again.ok && again.broken.join() === r.tools.broken.join()
        }
      }
      results.commits[c.sha] = {
        ...c,
        files,
        diffBytes: diff.length,
        ...r,
        outcome: outcome(r),
      }
      save(file + '.results.json', results)
      console.error(
        repo,
        i + 1 + '/' + work.selected.length,
        c.sha.slice(0, 8),
        outcome(r),
      )
    }
    results.spend = { beforeUsd: spentBefore, afterUsd: getSummary().spentUsd }
    save(file + '.results.json', results)
  } finally {
    const { rmSync } = await import('node:fs')
    rmSync(copy.dir, { recursive: true, force: true })
  }
}

function summarize(work, results) {
  const commits = work.selected
    .map((c) => results.commits[c.sha])
    .filter(Boolean)
  const count = (f) => commits.filter(f).length
  const applied = commits.filter((c) => c.applied)
  const breaks = applied.filter((c) => c.outcome === 'tool break')
  const failing = applied.filter((c) => !c.tools.ok)
  const byTool = {}
  for (const c of breaks)
    for (const t of c.tools.broken) byTool[t] = (byTool[t] ?? 0) + 1
  const per100 = (n, d) => (d ? Number(((100 * n) / d).toFixed(2)) : null)
  return {
    repo: work.repo,
    revision: work.revision,
    branch: work.branch,
    branchHead: work.branchHead,
    mergeBase: work.mergeBase,
    paths: work.paths,
    available: work.available,
    uiCommitsAvailable: work.available.forward + work.available.reverse,
    uiCommitsSelected: commits.length,
    // Replayed means the change applied and both checks ran; the rest are unknown.
    commitsReplayed: applied.length,
    forward: count((c) => c.direction === 'forward'),
    reverse: count((c) => c.direction === 'reverse'),
    applied: applied.length,
    notApplicable: commits.length - applied.length,
    applyTimeouts: count((c) => c.apply === 'timeout'),
    outcomes: Object.fromEntries(
      [
        'clean',
        'tool break',
        'unclassified failure',
        'app did not start',
        'plain test only',
        'not applicable',
      ].map((o) => [o, count((c) => c.outcome === o)]),
    ),
    toolBreaks: breaks.length,
    toolBreaksConfirmed: breaks.filter((c) => c.tools.confirmed).length,
    // A break where the plain test also lost the screen's content usually means the
    // template needs backend context the pinned copy lacks, not selector drift.
    toolOnlyBreaks: breaks.filter((c) => c.plain.ok).length,
    breaksWithContentLoss: breaks.filter((c) => !c.plain.ok).length,
    toolBreaksPer100Replayed: per100(breaks.length, applied.length),
    toolOnlyBreaksPer100Replayed: per100(
      breaks.filter((c) => c.plain.ok).length,
      applied.length,
    ),
    brokenTools: byTool,
    plainTest: {
      caughtToolBreaks: breaks.filter((c) => !c.plain.ok).length,
      missedToolBreaks: breaks.filter((c) => c.plain.ok).length,
      matrix: {
        releaseFailedPlainFailed: count(
          (c) => c.applied && !c.tools.ok && !c.plain.ok,
        ),
        releaseFailedPlainPassed: count(
          (c) => c.applied && !c.tools.ok && c.plain.ok,
        ),
        releasePassedPlainFailed: count(
          (c) => c.applied && c.tools.ok && !c.plain.ok,
        ),
        releasePassedPlainPassed: count(
          (c) => c.applied && c.tools.ok && c.plain.ok,
        ),
      },
    },
    failures: failing.map((c) => ({
      sha: c.sha,
      date: c.date,
      subject: c.subject,
      direction: c.direction,
      files: c.files,
      outcome: c.outcome,
      brokenTools: c.tools.broken,
      denials: c.tools.denials,
      error: c.tools.error ?? null,
      confirmed: c.tools.confirmed ?? null,
      plainCaught: !c.plain.ok,
      plainFailures: c.plain.failures,
    })),
    plainOnly: applied
      .filter((c) => c.tools.ok && !c.plain.ok)
      .map((c) => ({
        sha: c.sha,
        subject: c.subject,
        failures: c.plain.failures,
      })),
    control: results.control
      ? {
          source: results.control.source,
          releaseBrokenTools: results.control.tools?.broken,
          plainCaught: results.control.plain ? !results.control.plain.ok : null,
        }
      : undefined,
    baseline: results.baseline && {
      releasePassed: results.baseline.tools.passed,
      plainPassed: results.baseline.plain.ok,
    },
    spend: results.spend ?? null,
  }
}

const methodology = {
  model:
    'None. No repair is attempted and no model is called; spend is read from the budget ledger before and after each application.',
  window:
    'Per application, up to the limit of non-merge commits that touch the replay paths. Forward: commits on the upstream default branch not contained in the pinned revision, oldest first from the merge base. Reverse (only when forward commits run out): ancestors of the pinned revision, newest first, reverse-applied. Root imports are skipped.',
  replay:
    "Each commit's diff, restricted to the replay paths, is applied on its own (not cumulatively) with git apply onto a fresh archive of the pinned revision. Commits whose diff does not apply cleanly are counted as not applicable and are not run.",
  releaseCheck:
    "The release's own acceptance check (server/acceptance.mjs verify) runs on the mutated pinned copy with the release patch applied, in Chrome with WebMCP. Tool denials are recorded. A thrown check is attributed to a tool only when the error names it; Kanboard stops at its first failing tool, so later tools on the same change go unnamed. Every failing check is rerun once and marked confirmed when it fails the same way.",
  plainTest:
    "Substitute test, the strongest plain end-to-end test derivable from the release's recorded scenario without WebMCP: on the mutated, unconverted application it loads each recorded screen, waits for the recorded ready selector, checks the recorded visible text and draft fields, and fails on page errors or HTTP errors. For Kanboard it signs in, opens the seeded board and replays the profile scenario.",
  limits: [
    'Template and style diffs are applied onto a pinned copy, not onto the matching upstream backend. A change that needs new backend context can crash the page; that is reported as an unclassified failure or app start failure, not a tool break.',
    'Commits are replayed one at a time, so breaks that only emerge from several changes together are not seen, and commits that build on earlier unapplied commits do not apply.',
    'Reverse replay measures whether undoing a past change breaks the tools, a proxy for churn of the same size, not observed future drift.',
    "Selectors and checks are the release's own; a stricter or looser tool set would break at a different rate.",
    'Datasette forward commits come from the 1.0 line on main while the pin is on the 0.65.x branch, so many do not apply.',
    'RetailCheck has no upstream UI history beyond its initial import, so it contributes no replayed commits.',
  ],
}

async function parent() {
  const only = option('--only')
  const apps = releases().filter((a) => !only || a.repo === only)
  const report = load(studio + 'reports/drift-history.json', { apps: [] })
  const summaries = []
  for (const app of apps) {
    const path = mirror(app.repo, args.includes('--fetch'))
    const file = base + slug(app.repo)
    const fresh = plan(app, path)
    const old = load(file + '.plan.json')
    if (!old || JSON.stringify(old) !== JSON.stringify(fresh))
      save(file + '.plan.json', fresh)
    const run = spawnSync(
      process.execPath,
      [import.meta.filename, '--child', app.repo, ...args],
      {
        stdio: 'inherit',
        env: { ...process.env, OAW_PROJECT: app.profilePath },
      },
    )
    assert.equal(run.status, 0, app.repo + ' replay failed')
    if (args.includes('--plan')) continue
    summaries.push(summarize(fresh, load(file + '.results.json')))
  }
  if (args.includes('--plan')) return
  const merged = [
    ...report.apps.filter((a) => !summaries.some((s) => s.repo === a.repo)),
    ...summaries,
  ].sort((a, b) => a.repo.localeCompare(b.repo))
  const total = (k) => merged.reduce((n, a) => n + a[k], 0)
  const rate = (n) =>
    total('commitsReplayed')
      ? Number(((100 * n) / total('commitsReplayed')).toFixed(2))
      : null
  save(studio + 'reports/drift-history.json', {
    at: new Date().toISOString(),
    limitPerApp: limit,
    methodology,
    totals: {
      uiCommitsSelected: total('uiCommitsSelected'),
      commitsReplayed: total('commitsReplayed'),
      notApplicable: total('notApplicable'),
      toolBreaks: total('toolBreaks'),
      toolOnlyBreaks: total('toolOnlyBreaks'),
      breaksWithContentLoss: total('breaksWithContentLoss'),
      plainCaughtToolBreaks: merged.reduce(
        (n, a) => n + a.plainTest.caughtToolBreaks,
        0,
      ),
      toolBreaksPer100Replayed: rate(total('toolBreaks')),
      toolOnlyBreaksPer100Replayed: rate(total('toolOnlyBreaks')),
      killLine:
        'Bet 3 kill: fewer than 1 break per 100 UI commits. Rates here use replayed commits (applied and run) as the denominator; selected commits that did not apply are unknown, not break-free. The verdict depends on that denominator and on whether breaks with content loss count, so it is not settled by this replay.',
    },
    apps: merged,
  })
  console.log(
    JSON.stringify(
      merged.map((a) => [
        a.repo,
        a.uiCommitsSelected,
        a.commitsReplayed,
        a.toolBreaks,
        a.toolOnlyBreaks,
      ]),
    ),
  )
}

if (args[0] === '--child') await child(args[1])
else await parent()
