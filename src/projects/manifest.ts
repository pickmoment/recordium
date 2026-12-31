import { segments, renderSegments, type Segment } from '../editor/segments'
import { migrateLibrary } from '../takes/library'
import { rate, type Project, type Track, type Take } from './model'
import type { Encoding } from './codec'

export interface Source {
  key: string
  encoding: Encoding
  frames: number
  bytes: number
}
type Saved<T> = Omit<T, 'data'> & { clips?: Segment<number>[] }
export type Metadata = Omit<Project, 'track' | 'takes'> & {
  track: Saved<Track>
  takes: Saved<Take>[]
  duration: number
  sources?: Source[]
}

// Never reuse a file just because undo or the clipboard still owns its
// in-memory buffer. It must belong to this project's committed revision.
const stored = new WeakMap<Float32Array, Source>()
export function keys(meta?: Metadata) {
  return new Set(
    !meta ? [] : (meta.sources?.map((s) => s.key) ?? [meta.track.key, ...meta.takes.map((t) => t.key)]),
  )
}

export async function describe(
  p: Project,
  previous: Set<string>,
  write: (data: Float32Array) => Promise<Source>,
) {
  const sources: Source[] = []
  const indices = new Map<Float32Array, number>()
  const save = async <T extends Track | Take>({ data, ...fields }: T) => {
    const clips: Segment<number>[] = []
    for (const { source, ...clip } of segments(data)) {
      if (!source) {
        clips.push(clip)
        continue
      }
      let index = indices.get(source)
      if (index === undefined) {
        const existing = stored.get(source)
        const ref = existing && previous.has(existing.key) ? existing : await write(source)
        stored.set(source, ref)
        index = sources.push(ref) - 1
        indices.set(source, index)
      }
      clips.push({ ...clip, source: index })
    }
    return { ...fields, clips }
  }
  const track = await save(p.track)
  const takes: Saved<Take>[] = []
  for (const take of p.takes) takes.push(await save(take))
  return {
    ...p,
    updated: Date.now(),
    duration: p.track.data.length / rate,
    track,
    takes,
    sources,
  } satisfies Metadata
}

export async function hydrate(
  meta: Metadata,
  read: (key: string, ref?: Source) => Promise<Float32Array>,
): Promise<Project> {
  const { track, takes, sources, duration, ...p } = meta
  const buffers = new Map<string, Float32Array>()
  const load = async (key: string, ref?: Source) => {
    const cached = buffers.get(key)
    if (cached) return cached
    const data = await read(key, ref)
    stored.set(
      data,
      ref ?? { key, frames: data.length, encoding: { format: 'pcm32' }, bytes: data.byteLength },
    )
    buffers.set(key, data)
    return data
  }
  if (sources) for (const ref of sources) await load(ref.key, ref)
  const open = async <T extends Saved<Track> | Saved<Take>>({ clips, ...fields }: T) => {
    if (!sources) return { ...fields, data: await load(fields.key) }
    if (!clips) throw new Error('편집 구간 정보가 없습니다.')
    const data = renderSegments(
      clips.map(({ source, ...clip }) => {
        if (source === undefined) return clip
        const buffer = buffers.get(sources[source]?.key)
        if (!buffer) throw new Error('편집에 사용한 원본을 찾을 수 없습니다.')
        return { ...clip, source: buffer }
      }),
    )
    return { ...fields, data }
  }
  const current = await open(track)
  const library: Take[] = []
  for (const take of takes) library.push(await open(take))
  return migrateLibrary({ ...p, track: current, takes: library })
}
