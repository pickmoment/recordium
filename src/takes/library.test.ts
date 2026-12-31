import { expect, it } from 'vitest'
import { adjustTrack, emptyTrack, newProject, rate, type Take } from '../projects/model'
import { archive, restore } from '../projects/archive'
import {
  bindSource,
  groupsFor,
  matchVolume,
  placeTake,
  prepareTake,
  contextClip,
  removeTake,
  stageTake,
} from './library'
import { shortenPauses } from '../editor/pauses'

const signal = (n: number, amp = 0.5) =>
  Float32Array.from({ length: rate * n }, (_, i) => Math.sin(0.05 * i) * amp)
const recording = (key: string, n: number): Take => ({ key, data: signal(n, 0.25), name: key })
const span = { start: 1, end: 2 }
function sample() {
  const p = newProject()
  p.track = emptyTrack(signal(5))
  p.track.markers = [0.5, 1.4, 3]
  p.track.cues = [
    { line: 0, ...span },
    { line: 1, start: 2, end: 4 },
  ]
  return p
}
it('stages choices in the same group and restores the original PCM without changing its neighbours', () => {
  const p = sample()
  const staged = stageTake(p, span, recording('a', 0.5))
  expect(staged.track.data).toBe(p.track.data)
  const [source, take] = staged.takes
  const a = placeTake(staged.track, take, span)
  const next = stageTake({ ...staged, track: a }, { start: 1, end: 1.5 }, recording('b', 2))
  expect(groupsFor(next)).toHaveLength(1)
  expect(next.takes).toHaveLength(3)
  const b = placeTake(next.track, next.takes[2], { start: 1, end: 1.5 })
  expect(b.cues[1]).toEqual({ line: 1, start: 3, end: 5 })
  const restored = placeTake(b, source, { start: 1, end: 3 })
  expect(restored.data.every((v, i) => v === p.track.data[i])).toBe(true)
  expect(restored.cues).toEqual(p.track.cues)
  expect(restored.markers).toEqual(p.track.markers)
})
it('changes subsequent anchors and clears the link after cutting through a region', () => {
  let p = stageTake(sample(), span, recording('a', 0.5))
  p = stageTake(p, { start: 3, end: 4 }, recording('b', 0.8))
  const changed = placeTake(p.track, p.takes[1], span)
  expect(changed.regions?.find((r) => r.id === p.takes[3].group)?.start).toBe(2.5)
  const cut = adjustTrack(changed, signal(4), { start: 2.25, end: 2.75 }, 'splice')
  expect(cut.regions).toHaveLength(1)
  expect(groupsFor({ ...p, track: cut }).find((g) => g.id === p.takes[3].group)?.region).toBeUndefined()
})
it('shifts regions on silence reduction and trim', () => {
  const p = stageTake(sample(), span, recording('a', 0.5))
  const cut = { start: 0.25, end: 0.75 }
  const track = shortenPauses(p.track, rate, [{ cut, original: cut }])
  expect(track.regions?.[0].start).toBe(0.5)
  const trimmed = adjustTrack(track, signal(2), { start: 0.25, end: 2.25 }, 'trim')
  expect(trimmed.regions?.[0].start).toBe(0.25)
})
it('level matching and contextual preview use the exact audio that will be applied', () => {
  const p = stageTake(sample(), span, recording('a', 0.5))
  const take = p.takes[1]
  const gain = matchVolume(p.takes[0].data, take.data)!.gain
  expect(gain).toBeCloseTo(6, 1)
  const preview = contextClip(p.track, span, prepareTake(p.track, span, take, gain), 3)
  const applied = placeTake(p.track, take, span, gain)
  expect(preview.length).toBe(applied.data.length)
  expect(preview.every((v, i) => v === applied.data[i])).toBe(true)
})
it('deletes the active candidate without affecting the timeline', () => {
  const p = stageTake(sample(), span, recording('a', 0.5))
  const track = placeTake(p.track, p.takes[1], span)
  const next = removeTake(track, p.takes, p.takes[1])
  expect(next.track.data).toBe(track.data)
  expect(next.track.regions?.[0].active).toBeUndefined()
  expect(removeTake(next.track, next.takes, p.takes[0]).track.regions).toHaveLength(0)
})
it('preserves the applied option after backup and remaps its storage key', async () => {
  const p = stageTake(sample(), span, recording('a', 0.5))
  p.track = placeTake(p.track, p.takes[1], span)
  const out = await restore(archive(p))
  expect(out.takes[1].key).not.toBe(p.takes[1].key)
  expect(groupsFor(out)[0].region?.active).toBe(out.takes[1].key)
  expect(out.takes[0].snapshot).toBe(true)
})
it('keeps an original take when a smaller region is replaced', () => {
  const p = sample()
  const t = { key: p.track.key, data: p.track.data, name: '전체' }
  p.takes = [t]
  p.track = bindSource(p.track, t)
  const staged = stageTake(p, span, recording('a', 0.5))
  const next = placeTake(staged.track, staged.takes[2], span)
  expect(next.regions?.find((r) => r.id === t.key)).toMatchObject({ start: 0, end: 4.5, active: undefined })
})
