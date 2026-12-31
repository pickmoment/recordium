import { it, expect } from 'vitest'
import { adjustTrack, emptyTrack, newProject, rate } from './model'
import { archive, restore } from './archive'
it('adjusts cue and marker locations when shortening a punch-in', () => {
  const t = emptyTrack(new Float32Array(rate * 5))
  t.cues = [
    { line: 0, start: 0, end: 2 },
    { line: 1, start: 2, end: 4 },
    { line: 2, start: 4, end: 5 },
  ]
  t.markers = [2, 4, 4.5]
  const changed = adjustTrack(t, new Float32Array(rate * 3), { start: 2, end: 4 }, 'splice')
  expect(changed.cues).toEqual([
    { line: 0, start: 0, end: 2 },
    { line: 2, start: 2, end: 3 },
  ])
  expect(changed.markers).toEqual([2, 2.5])
})
it('keeps nearby cues at their boundaries when inserting a line', () => {
  const t = emptyTrack(new Float32Array(rate * 3))
  t.cues = [
    { line: 0, start: 0, end: 1 },
    { line: 2, start: 1, end: 3 },
  ]
  const changed = adjustTrack(t, new Float32Array(rate * 4), { start: 1, end: 1 }, 'splice')
  expect(changed.cues).toEqual([
    { line: 0, start: 0, end: 1 },
    { line: 2, start: 2, end: 4 },
  ])
})
it('preserves original takes, script and waveform with new storage keys', async () => {
  const p = newProject('테스트')
  p.text = '내 목소리'
  p.track = emptyTrack(Float32Array.of(0.4, -0.6))
  p.takes = [{ key: 'take', name: '원본', data: Float32Array.of(1, 0) }]
  const backup = archive(p)
  const loaded = await restore(backup)
  expect(loaded.track.data).toEqual(p.track.data)
  expect(loaded.track.key).not.toBe(p.track.key)
  expect(loaded.id).not.toBe(p.id)
  expect(loaded.text).toBe(p.text)
  expect(loaded.takes[0].data).toEqual(p.takes[0].data)
  await expect(restore(backup.slice(0, -1))).rejects.toThrow()
})
