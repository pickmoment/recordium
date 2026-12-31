import { copyRegion, fade, keepEdges, region, rememberPlan, segments } from './segments'
export type Range = { start: number; end: number }
export type Edit = 'cut' | 'silence' | 'trim' | 'fadeIn' | 'fadeOut' | 'replace'
export type Command =
  | Exclude<Edit, 'replace'>
  | 'undo'
  | 'redo'
  | 'loop'
  | 'rerecord'
  | 'import'
  | 'split'
  | 'copy'
  | 'paste'
  | 'pauses'

const clamp = (x: number, max: number) => Math.min(max, Math.max(0, x))

export function sampleRange(range: Range, rate: number, length: number): Range {
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(range.start) || !Number.isFinite(range.end)) {
    throw new RangeError('유효하지 않은 오디오 구간입니다.')
  }
  const start = clamp(Math.round(range.start * rate), length)
  const end = clamp(Math.round(range.end * rate), length)
  return { start: Math.min(start, end), end: Math.max(start, end) }
}

// Crossfade short reflected tails at a join. This preserves every clip's duration and
// prevents discarded samples from leaking back into the replacement or cut.
export function crossfade(out: Float32Array, join: number, radius: number) {
  if (join === 0 || join === out.length || !radius) return []
  const count = Math.min(radius, join, out.length - join)
  for (let i = 0; i < count; i++) {
    const left = join - 1 - i
    const right = join + i
    const mix = (1 + Math.cos((Math.PI * i) / count)) / 4
    const difference = (out[right] - out[left]) * mix
    out[left] += difference
    out[right] -= difference
  }
  return [{ start: join - count, end: join + count }]
}

/** Immutable mono PCM edits. Seconds are rounded once onto the sample grid. */
export function editAudio(
  data: Float32Array,
  rate: number,
  range: Range,
  cmd: Edit,
  replacement?: Float32Array,
): Float32Array {
  const { start, end } = sampleRange(range, rate, data.length)
  const radius = Math.max(1, Math.round(rate * 0.003))
  if (start === end && (cmd !== 'replace' || !replacement?.length)) return data
  if (cmd === 'trim') {
    const out = copyRegion(data, start, end)
    const length = Math.min(radius, Math.floor(out.length / 2))
    if (start > 0) fade(out, 0, length, true)
    if (end < data.length) fade(out, out.length - length, out.length, false)
    return out
  }
  if (cmd === 'cut' || cmd === 'replace') {
    const insert = cmd === 'replace' ? replacement : undefined
    const length = insert?.length ?? 0
    const out = new Float32Array(data.length - (end - start) + length)
    out.set(data.subarray(0, start))
    if (insert) out.set(insert, start)
    out.set(data.subarray(end), start + length)
    const size = length ? Math.min(radius, Math.floor(length / 2)) : radius
    rememberPlan(out, [...region(data, 0, start), ...(insert ? segments(insert) : []), ...region(data, end)])
    const edges = crossfade(out, start, size)
    if (length) edges.push(...crossfade(out, start + length, size))
    keepEdges(out, edges)
    return out
  }
  const out = rememberPlan(data.slice(), segments(data))
  if (cmd === 'silence') {
    out.fill(0, start, end)
    rememberPlan(out, [...region(data, 0, start), { start: 0, length: end - start }, ...region(data, end)])
    fade(out, Math.max(0, start - radius), start, false)
    fade(out, end, Math.min(data.length, end + radius), true)
  } else {
    fade(out, start, end, cmd === 'fadeIn')
  }
  return out
}
