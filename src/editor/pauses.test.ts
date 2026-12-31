import { describe, expect, it } from 'vitest'
import type { Track } from '../projects/model'
import { findPauses, scanLevels, shortenPauses } from './pauses'

describe('long pause editor', () => {
  const rate = 1000
  const data = new Float32Array(4000).fill(0.5).fill(0.001, 500, 1500).fill(-0.001, 2000, 3500)
  const scan = scanLevels(data, rate)
  const found = findPauses(scan, -43, 0.5, 0.2)
  const track: Track = {
    key: 'track',
    data,
    markers: [0.1, 0.65, 1.25, 1.8, 2.2, 3.8],
    cues: [
      { line: 1, start: 0, end: 1.6 },
      { line: 2, start: 1.6, end: 4 },
    ],
  }

  it('applies the dB threshold and minimum duration to precomputed levels', () => {
    expect(found).toEqual([
      { original: { start: 0.5, end: 1.5 }, cut: { start: 0.6, end: 1.4 } },
      { original: { start: 2, end: 3.5 }, cut: { start: 2.1, end: 3.4 } },
    ])
    expect(findPauses(scan, -68, 0.5, 0.2)).toHaveLength(0)
    expect(findPauses(scan, -43, 1.1, 0.2)).toHaveLength(1)
    expect(findPauses(scan, -43, 1.1, 2)).toHaveLength(0)
  })

  it('closes the last run at the final sample, including partial analysis frames', () => {
    const quiet = scanLevels(new Float32Array(1007), rate)
    expect(findPauses(quiet, -50, 1, 0.201)).toEqual([
      { original: { start: 0, end: 1.007 }, cut: { start: 0.1, end: 0.906 } },
    ])
    expect(findPauses(scanLevels(new Float32Array(), rate), -50, 0.1, 0.05)).toEqual([])
  })

  it('copies the kept samples once, remaps cue boundaries and merges coincident markers', () => {
    const result = shortenPauses(track, rate, [...found].reverse())
    expect(result.key).not.toBe(track.key)
    expect(result.data.length).toBe(1900)
    expect(result.data[1800]).toBe(0.5)
    expect(result.markers).toEqual([0.1, 0.6, 1, 1.3, 1.7])
    expect(result.cues).toEqual([
      { line: 1, start: 0, end: 0.8 },
      { line: 2, start: 0.8, end: 1.9 },
    ])
    expect(track.data).toHaveLength(4000)
    expect(track.cues[1].end).toBe(4)
  })

  it('leaves excluded intervals alone and smooths the new join', () => {
    const sample = data.slice()
    sample.fill(0.002, 3400, 3500)
    const result = shortenPauses({ ...track, data: sample }, rate, found.slice(1))
    expect(result.data).toHaveLength(2700)
    expect(result.data.slice(0, 2000)).toEqual(data.slice(0, 2000))
    expect(result.data[2099]).toBe(result.data[2100])
    expect(shortenPauses(track, rate, [])).toBe(track)
  })
})
