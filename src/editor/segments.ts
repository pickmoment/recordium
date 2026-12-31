// A rendered buffer is immutable. Keep its source spans only as long as the
// buffer is reachable (including the clipboard and undo history).
type Envelope = { kind: 'in' | 'out'; offset: number; length: number } | { kind: 'gain'; scale: number }
export interface Segment<T> {
  source?: T
  start: number
  length: number
  effects?: Envelope[]
  // Only the few milliseconds mixed across a join depend on both neighbours.
  edge?: number[]
}
type Clip = Segment<Float32Array>
const plans = new WeakMap<Float32Array, Clip[]>()

export function segments(data: Float32Array): Clip[] {
  return plans.get(data) ?? (data.length ? [{ source: data, start: 0, length: data.length }] : [])
}

export function region(data: Float32Array, from = 0, to = data.length): Clip[] {
  const result: Clip[] = []
  let pos = 0
  for (const clip of segments(data)) {
    if (pos >= to) break
    const skip = Math.max(0, from - pos)
    const length = Math.min(to - pos, clip.length) - skip
    if (length === clip.length) result.push(clip)
    else if (length > 0) {
      result.push({
        ...clip,
        length,
        start: clip.edge ? 0 : clip.start + skip,
        edge: clip.edge?.slice(skip, skip + length),
        effects: clip.effects?.map((e) => (e.kind === 'gain' ? e : { ...e, offset: e.offset + skip })),
      })
    }
    pos += clip.length
  }
  return result
}

export function rememberPlan(data: Float32Array, clips: Clip[]) {
  if (clips.reduce((n, c) => n + c.length, 0) !== data.length)
    throw new Error('편집 구간 길이가 일치하지 않습니다.')
  plans.set(data, clips)
  return data
}

export function copyRegion(data: Float32Array, from: number, to: number) {
  return rememberPlan(data.slice(from, to), region(data, from, to))
}

export function withGain(clips: Clip[], scale: number) {
  if (scale === 1) return clips
  return clips.map((c): Clip => ({ ...c, effects: [...(c.effects ?? []), { kind: 'gain', scale }] }))
}

export function fade(data: Float32Array, start: number, end: number, fadeIn: boolean) {
  const length = end - start
  let offset = 0
  const clips = region(data, start, end).map((c): Clip => {
    const effect: Envelope = { kind: fadeIn ? 'in' : 'out', length, offset }
    offset += c.length
    return { ...c, effects: [...(c.effects ?? []), effect] }
  })
  apply(data, start, length, { kind: fadeIn ? 'in' : 'out', length, offset: 0 })
  rememberPlan(data, [...region(data, 0, start), ...clips, ...region(data, end)])
}

function apply(out: Float32Array, pos: number, length: number, effect: Envelope) {
  if (effect.kind === 'gain') {
    for (let i = 0; i < length; i++) out[pos + i] *= effect.scale
    return
  }
  for (let i = 0; i < length; i++) {
    const phase = effect.kind === 'in' ? effect.offset + i : effect.length - 1 - effect.offset - i
    out[pos + i] *= Math.sin((Math.PI * 0.5 * phase) / Math.max(1, effect.length - 1))
  }
}

// Called after crossfades. Merge overlapping joins before saving their final samples.
export function keepEdges(out: Float32Array, spans: { start: number; end: number }[]) {
  if (!spans.length) return
  const clips: Clip[] = []
  let cursor = 0
  for (let i = 0; i < spans.length; i++) {
    const start = spans[i].start
    let end = spans[i].end
    while (i + 1 < spans.length && spans[i + 1].start <= end) end = Math.max(end, spans[++i].end)
    clips.push(...region(out, cursor, start), {
      start: 0,
      length: end - start,
      edge: Array.from(out.subarray(start, end)),
    })
    cursor = end
  }
  rememberPlan(out, [...clips, ...region(out, cursor)])
}

export function renderSegments(clips: Clip[]) {
  const only = clips.length === 1 ? clips[0] : undefined
  if (only?.source && !only.effects?.length && !only.start && only.length === only.source.length)
    return only.source
  const out = new Float32Array(clips.reduce((n, c) => n + c.length, 0))
  let pos = 0
  for (const clip of clips) {
    const { source, start, length, edge } = clip
    if (source) {
      if (start < 0 || start + length > source.length) throw new Error('오디오 원본 구간을 읽을 수 없습니다.')
      out.set(source.subarray(start, start + length), pos)
    } else if (edge) out.set(edge, pos)
    for (const effect of clip.effects ?? []) apply(out, pos, length, effect)
    pos += length
  }
  return rememberPlan(out, clips)
}
