import { keepEdges, region, rememberPlan } from './segments'
import type { Track } from '../projects/model'
import { crossfade, sampleRange, type Range } from './edits'

type QuietScan = { levels: Float32Array; frame: number; rate: number; length: number }
export interface Pause {
  original: Range
  cut: Range
}

// One pass per track. Store only 100 envelopes per second so dragging the
// threshold doesn't scan all of the original samples again.
export function scanLevels(data: Float32Array, rate: number): QuietScan {
  const frame = Math.max(1, Math.round(rate / 100))
  const levels = new Float32Array(Math.ceil(data.length / frame))
  for (let n = 0; n < levels.length; n++) {
    const start = n * frame
    const end = Math.min(data.length, start + frame)
    let power = 0
    let peak = 0
    for (let i = start; i < end; i++) {
      power += data[i] * data[i]
      peak = Math.max(peak, Math.abs(data[i]))
    }
    // Protect short transients that are louder than the frame average.
    levels[n] = 20 * Math.log10(Math.max(1e-8, Math.sqrt(power / (end - start)), peak * 0.25))
  }
  return { levels, frame, rate, length: data.length }
}

export function findPauses(scan: QuietScan, threshold: number, minimum: number, keep: number): Pause[] {
  const { levels, frame, rate, length } = scan
  const results: Pause[] = []
  const retain = Math.round(keep * rate)
  let first = -1
  for (let i = 0; i <= levels.length; i++) {
    if (levels[i] < threshold) {
      if (first < 0) first = i
    } else if (first >= 0) {
      const start = first * frame
      const end = Math.min(i * frame, length)
      first = -1
      if (end - start < Math.round(minimum * rate) || end - start <= retain) continue
      const left = Math.floor(retain / 2)
      results.push({
        original: { start: start / rate, end: end / rate },
        cut: { start: (start + left) / rate, end: (end - retain + left) / rate },
      })
    }
  }
  return results
}

export function shortenPauses(track: Track, rate: number, chosen: Pause[]): Track {
  const spans = chosen
    .map((p) => sampleRange(p.cut, rate, track.data.length))
    .sort((a, b) => a.start - b.start)
  const cuts: { start: number; end: number; removed: number }[] = []
  let removed = 0
  for (const { start, end } of spans) {
    const prior = cuts.at(-1)?.end ?? 0
    const left = Math.max(prior, start)
    if (end <= left) continue
    removed += end - left
    cuts.push({ start: left, end, removed })
  }
  if (!removed) return track
  const data = new Float32Array(track.data.length - removed)
  const clips = []
  let cursor = 0
  let offset = 0
  for (const { start, end } of cuts) {
    clips.push(...region(track.data, cursor, start))
    data.set(track.data.subarray(cursor, start), offset)
    offset += start - cursor
    cursor = end
  }
  data.set(track.data.subarray(cursor), offset)
  clips.push(...region(track.data, cursor))
  rememberPlan(data, clips)
  keepEdges(
    data,
    cuts.flatMap((cut) => crossfade(data, cut.end - cut.removed, Math.round(rate * 0.003))),
  )

  const shift = (time: number) => {
    const sample = Math.round(time * rate)
    let low = 0
    let high = cuts.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (cuts[mid].start <= sample) low = mid + 1
      else high = mid
    }
    if (!low) return sample / rate
    const cut = cuts[low - 1]
    return (Math.max(sample, cut.end) - cut.removed) / rate
  }
  const cues = track.cues
    .map((c) => ({ ...c, start: shift(c.start), end: shift(c.end) }))
    .filter((c) => c.end > c.start)
  const markers = [...new Set(track.markers.map(shift))].filter((t) => t > 0 && t < data.length / rate)
  const regions = track.regions?.flatMap((region) => {
    const start = shift(region.start)
    const end = shift(region.end)
    if (start >= end) return []
    const changed = Math.abs(end - start - (region.end - region.start)) > 1 / rate
    return [{ ...region, start, end, active: changed ? undefined : region.active }]
  })
  return { ...track, key: crypto.randomUUID(), data, markers, cues, regions }
}
