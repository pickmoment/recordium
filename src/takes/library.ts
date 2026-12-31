import { copyRegion, keepEdges, region, rememberPlan, segments, withGain } from '../editor/segments'
import { adjustTrack, lengthOf, rate, uid, type Take, type Track, type Project } from '../projects/model'
import { sampleRange, type Range } from '../editor/edits'
import { sameRange, type TakeRegion } from './regions'

export type TakeGroup = { id: string; region?: TakeRegion; items: Take[]; title: string }
export const countTakes = (takes: Take[]) => takes.filter((t) => !t.snapshot).length
export const nextNumber = (takes: Take[]) =>
  1 + takes.reduce((last, t) => Math.max(last, Number(t.name.match(/테이크 (\d+)$/)?.[1] ?? 0)), 0)
export function bindSource(track: Track, take: Take): Track {
  const id = take.group ?? take.key
  return { ...track, regions: [{ id, start: 0, end: lengthOf(track.data), active: take.key }] }
}

// Old recordings only carry a line index or a PCM reference. Never infer
// arbitrary punch-in positions from list order or the current playhead.
export function migrateLibrary(p: Project): Project {
  if (p.track.regions) return p
  const regions: TakeRegion[] = []
  const takes = p.takes.map((t) => {
    const cue = t.line === undefined ? undefined : p.track.cues.find((c) => c.line === t.line)
    const source = t.key === p.track.key
    if (!cue && !source) return t
    const span = cue ?? { start: 0, end: lengthOf(p.track.data) }
    const known = regions.find((r) => sameRange(r, span))
    const id = known?.id ?? uid()
    if (!known) regions.push({ id, start: span.start, end: span.end, active: source ? t.key : undefined })
    return { ...t, group: id }
  })
  return { ...p, track: { ...p.track, regions }, takes }
}

export function groupsFor(p: Project): TakeGroup[] {
  const buckets = new Map<string, Take[]>()
  for (const t of p.takes) {
    const id = t.group ?? t.key
    if (!buckets.has(id)) buckets.set(id, [])
    buckets.get(id)!.push(t)
  }
  let number = 0,
    loose = 0
  const groups: TakeGroup[] = []
  for (const [id, items] of buckets) {
    const region = p.track.regions?.find((r) => r.id === id)
    const line = region && p.track.cues.find((c) => sameRange(c, region))?.line
    const full = region && sameRange(region, { start: 0, end: lengthOf(p.track.data) })
    const title = !region
      ? '위치 미연결 ' + ++loose
      : line !== undefined
        ? line + 1 + '번 문장'
        : full
          ? '전체 녹음'
          : '구간 ' + ++number
    groups.push({ id, region, items, title })
  }
  return groups.sort((a, b) => (a.region?.start ?? Infinity) - (b.region?.start ?? Infinity))
}

export function closestGroup(groups: TakeGroup[], selection: Range | null, cursor: number) {
  const matching = groups.filter(
    (g) =>
      g.region &&
      (selection ? sameRange(g.region, selection) : cursor >= g.region.start && cursor < g.region.end),
  )
  return (
    matching.sort((a, b) => a.region!.end - a.region!.start - (b.region!.end - b.region!.start))[0] ??
    groups[0]
  )
}

export function stageTake(p: Project, span: Range, take: Take): Project {
  const { start, end } = sampleRange(span, rate, p.track.data.length)
  const target = { start: start / rate, end: end / rate }
  const found = p.track.regions?.find((r) => sameRange(r, target))
  const group = found?.id ?? uid()
  const takes = [...p.takes]
  const regions = [...(p.track.regions ?? [])]
  if (!found) {
    const original: Take = {
      key: uid(),
      group,
      name: '원본 구간',
      snapshot: true,
      data: copyRegion(p.track.data, start, end),
      markers: p.track.markers.filter((t) => t > target.start && t < target.end).map((t) => t - target.start),
    }
    takes.push(original)
    regions.push({ ...target, id: group, active: original.key })
  }
  takes.push({ ...take, group })
  return { ...p, takes, track: { ...p.track, regions } }
}

export function removeTake(track: Track, takes: Take[], target: Take) {
  const remaining = takes.filter((t) => t.key !== target.key)
  const group = target.group ?? target.key
  const keep = remaining.some((t) => (t.group ?? t.key) === group)
  const regions = track.regions
    ?.filter((r) => r.id !== group || keep)
    .map((r) => (r.active === target.key ? { ...r, active: undefined, gain: undefined } : r))
  return { track: { ...track, regions }, takes: remaining }
}

export function measure(samples: Float32Array) {
  let sum = 0,
    peak = 0
  for (const v of samples) {
    sum += v * v
    peak = Math.max(peak, Math.abs(v))
  }
  return { rms: Math.sqrt(sum / Math.max(1, samples.length)), peak }
}

export function matchVolume(source: Float32Array, take: Float32Array) {
  const current = measure(source),
    next = measure(take)
  if (current.rms < 1e-6 || next.rms < 1e-6) return null
  const delta = 20 * Math.log10(next.rms / current.rms)
  const gain = Math.min(Math.max(-12, -delta), 12, 20 * Math.log10(1 / next.peak))
  return { delta, gain }
}

// Blend inside the incoming clip only. Repeated auditions and replacements
// must never compound changes to the neighbouring audio.
export function prepareTake(track: Track, span: Range, take: Take, gain: number) {
  const { start, end } = sampleRange(span, rate, track.data.length)
  if (take.snapshot && !gain) return take.data
  const data = take.data.slice()
  const scale = 10 ** (gain / 20)
  if (gain) for (let i = 0; i < data.length; i++) data[i] *= scale
  const size = Math.min(Math.floor(data.length / 2), Math.round(rate * 0.003))
  for (let i = 0; i < size; i++) {
    const amount = 0.5 + 0.5 * Math.cos((Math.PI * i) / size)
    if (start > i) data[i] += (track.data[start - 1 - i] - data[i]) * amount
    const last = data.length - 1 - i
    if (end + i < track.data.length) data[last] += (track.data[end + i] - data[last]) * amount
  }
  rememberPlan(data, withGain(segments(take.data), scale))
  const left = Math.min(size, start),
    right = Math.min(size, track.data.length - end)
  keepEdges(data, [
    ...(left ? [{ start: 0, end: left }] : []),
    ...(right ? [{ start: data.length - right, end: data.length }] : []),
  ])
  return data
}

export function contextClip(track: Track, span: Range, insert: Float32Array, contextSeconds: number) {
  const { start, end } = sampleRange(span, rate, track.data.length)
  const padding = Math.round(rate * contextSeconds)
  const before = track.data.subarray(Math.max(0, start - padding), start)
  const after = track.data.subarray(end, end + padding)
  const data = new Float32Array(before.length + insert.length + after.length)
  data.set(before)
  data.set(insert, before.length)
  data.set(after, before.length + insert.length)
  return rememberPlan(data, [
    ...region(track.data, start - before.length, start),
    ...segments(insert),
    ...region(track.data, end, end + after.length),
  ])
}

export function placeTake(track: Track, take: Take, span: Range, gain = 0, line?: number): Track {
  const { start, end } = sampleRange(span, rate, track.data.length)
  const at = start / rate
  const selected = { start: at, end: end / rate }
  const clip = prepareTake(track, selected, take, gain)
  const data = contextClip(track, selected, clip, lengthOf(track.data))
  const next = adjustTrack(track, data, selected, 'splice')
  const region = {
    id: take.group ?? take.key,
    start: at,
    end: (start + clip.length) / rate,
    active: take.key,
    gain,
  }
  next.regions = [...(next.regions ?? []).filter((r) => r.id !== region.id), region]
  if (line !== undefined) {
    next.cues = next.cues
      .filter((c) => c.line !== line)
      .concat({ line, start: at, end: region.end })
      .sort((a, b) => a.start - b.start)
  }
  if (take.markers?.length) {
    next.markers = [...new Set([...next.markers, ...take.markers.map((t) => t + at)])].sort((a, b) => a - b)
  }
  return next
}
