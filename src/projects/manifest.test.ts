import { expect, it, vi } from 'vitest'
import { editAudio } from '../editor/edits'
import { shortenPauses } from '../editor/pauses'
import { copyRegion } from '../editor/segments'
import { stageTake, placeTake, removeTake } from '../takes/library'
import { emptyTrack, newProject, rate } from './model'
import { describe, hydrate, keys, type Metadata, type Source } from './manifest'
import { pack, unpack } from './codec'

const sound = (frames = rate) => Float32Array.from({ length: frames }, (_, i) => Math.sin(i * 0.04) * 0.5)
const fileStore = () => {
  const files = new Map<string, Float32Array>()
  const write = vi.fn(async (data: Float32Array): Promise<Source> => {
    const key = String(files.size)
    files.set(key, data.slice())
    return { key, bytes: data.byteLength, frames: data.length, encoding: { format: 'pcm32' } }
  })
  const reopen = (meta: Metadata) =>
    hydrate(JSON.parse(JSON.stringify(meta)), async (key) => files.get(key)!.slice())
  return { write, reopen }
}

it('rebuilds nested edits, copied fades and overlapping pause joins from one source', async () => {
  const { write, reopen } = fileStore()
  const p = newProject()
  const data = sound()
  p.track = emptyTrack(data)
  p.takes = [{ key: p.track.key, name: '원본', data }]
  const first = await describe(p, new Set(), write)
  const cut = editAudio(data, rate, { start: 0.3, end: 0.4 }, 'cut')
  const fade = editAudio(cut, rate, { start: 0.1, end: 0.85 }, 'fadeOut')
  const paste = editAudio(fade, rate, { start: 0.05, end: 0.15 }, 'replace', copyRegion(fade, 3000, 19000))
  const mute = editAudio(paste, rate, { start: 0.4, end: 0.5 }, 'silence')
  const trim = editAudio(mute, rate, { start: 0.02, end: 1 }, 'trim')
  const track = emptyTrack(editAudio(trim, rate, { start: 0, end: 0.9 }, 'fadeIn'))
  p.track = shortenPauses(
    track,
    rate,
    [
      { start: 0.6, end: 0.7 },
      { start: 0.701, end: 0.75 },
    ].map((cut) => ({ cut, original: cut })),
  )
  const edited = await describe(p, keys(first), write)
  expect(write).toHaveBeenCalledTimes(1)
  expect(edited.sources).toEqual(first.sources)
  expect(JSON.stringify(edited).length).toBeLessThan(data.byteLength / 4)
  const reopened = await reopen(edited)
  expect(reopened.track.data.every((x, i) => x === p.track.data[i])).toBe(true)
  expect(reopened.track.data.length).toBe(p.track.data.length)
  expect((await describe(reopened, keys(edited), write)).sources).toEqual(first.sources)
  expect(write).toHaveBeenCalledTimes(1)
})

it('keeps a deleted applied take, drops unreferenced files and rewrites them on undo', async () => {
  const { write, reopen } = fileStore()
  const p = newProject()
  p.track = emptyTrack(sound())
  const span = { start: 0.2, end: 0.5 }
  const staged = stageTake(p, span, { key: 'b', name: 'take', data: sound(16000) })
  const first = await describe(staged, new Set(), write)
  expect(first.sources).toHaveLength(2)
  expect(first.takes[0].clips).toEqual([{ source: 0, start: 9600, length: 14400 }])
  const take = staged.takes[1]
  const track = placeTake(staged.track, take, span, 3)
  const deleted = { ...staged, ...removeTake(track, staged.takes, take) }
  const second = await describe(deleted, keys(first), write)
  expect(second.sources).toEqual(first.sources)
  const restored = await reopen(second)
  expect(restored.track.data.every((v, i) => v === track.data[i])).toBe(true)
  const third = await describe(p, keys(second), write)
  expect(third.sources).toHaveLength(1)
  const undo = await describe(deleted, keys(third), write)
  expect(undo.sources[1].key).not.toBe(first.sources[1].key)
  expect(write).toHaveBeenCalledTimes(3)
})

it('reads a legacy project with shared PCM without rewriting or quantizing it', async () => {
  const { track, takes, ...p } = newProject()
  const data = sound(1234)
  const legacy = {
    ...p,
    duration: data.length / rate,
    track: { key: track.key, markers: [], cues: [] },
    takes: [{ name: 'old', key: track.key }],
  }
  const read = vi.fn(async () => data)
  const project = await hydrate(legacy, read)
  expect(read).toHaveBeenCalledTimes(1)
  expect(project.track.data).toBe(project.takes[0].data)
  const { write } = fileStore()
  const migrated = await describe(project, keys(legacy), write)
  expect(migrated.sources[0].encoding.format).toBe('pcm32')
  expect(migrated.sources[0].key).toBe(track.key)
  expect(write).not.toHaveBeenCalled()
})

it('preserves out-of-range floats and rejects truncated PCM', async () => {
  const data = Float32Array.of(1.7, -2.1, 0.456)
  vi.stubGlobal('OfflineAudioContext', class {})
  try {
    const { blob, encoding } = await pack(data)
    expect(encoding.format).toBe('pcm32')
    expect(await unpack(blob, encoding, data.length)).toEqual(data)
    await expect(unpack(blob.slice(0, -1), encoding, data.length)).rejects.toThrow()
  } finally {
    vi.unstubAllGlobals()
  }
})
