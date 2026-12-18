import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

export function luminance(path) {
  // Average every decoded frame, including the very first encoded frame.
  return execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    path,
    '-vf',
    'scale=72:45:flags=area,format=gray,scale=1:1:flags=area',
    '-f',
    'rawvideo',
    '-',
  ])
}

// Find visible strokes in the loader area, excluding blank browser paint.
export function firstPaint(path) {
  const samples = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      path,
      '-vf',
      'crop=240:160,signalstats,metadata=print:file=-',
      '-frames:v',
      '20',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  )
    .split(/^frame:/m)
    .slice(1)
  return samples.findIndex((frame) => {
    const low = Number(frame.match(/YMIN=(\d+)/)?.[1])
    const high = Number(frame.match(/YMAX=(\d+)/)?.[1])
    return high - low > 80
  })
}

export function checkTheme(name) {
  const path = 'reports/clips/' + name + '-motion.mp4'
  const frames = luminance(path)
  assert.equal(firstPaint(path), 0, name + ' blank opening frame')
  const light = name === 'assistant-readiness'
  assert.ok(frames.length)
  const mismatch = frames.findIndex((value) =>
    light ? value < 140 : value > 110,
  )
  assert.equal(mismatch, -1, name + ' unexpected theme at frame ' + mismatch)
  console.log(
    name,
    frames.length,
    'frames',
    Math.min(...frames),
    Math.max(...frames),
  )
}
