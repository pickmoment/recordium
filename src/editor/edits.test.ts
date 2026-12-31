import { describe, expect, it } from 'vitest'
import { editAudio, sampleRange, type Edit } from './edits'
import { formatTime, Waveform } from './waveform'

describe('sample-accurate edits', () => {
  const rate = 1000
  const range = { start: 0.01, end: 0.02 }
  const source = new Float32Array(30).fill(1, 0, 10).fill(0.2, 10, 20).fill(-1, 20)

  it('rounds, orders, and clamps selection edges', () => {
    expect(sampleRange({ start: 0.0307, end: -4 }, rate, 30)).toEqual({ start: 0, end: 30 })
    expect(sampleRange({ start: 0.00349, end: 0.00651 }, rate, 30)).toEqual({ start: 3, end: 7 })
    expect(() => sampleRange(range, 0, 30)).toThrow(RangeError)
  })

  it('deletes the exact sample count and smooths the incoming boundary', () => {
    const out = editAudio(source, rate, range, 'cut')
    expect(out.length).toBe(20)
    expect(out[0]).toBe(1)
    expect(out[9]).toBe(out[10])
    expect(out[19]).toBe(-1)
    expect(out[9]).toBe(0)
    const altered = source.slice()
    altered.fill(1, 10, 20)
    expect(editAudio(altered, rate, range, 'cut')).toEqual(out)
  })

  it('splices an arbitrary length take, preserving the rest of the track and both joins', () => {
    const take = new Float32Array(14).fill(0.75)
    const out = editAudio(source, rate, range, 'replace', take)
    expect(out.length).toBe(34)
    expect(out[9]).toBe(out[10])
    expect(out[16]).toBe(0.75)
    expect(out[23]).toBe(out[24])
    expect(take.every((v) => v === 0.75)).toBe(true)
    const insert = editAudio(source, rate, { start: 0, end: 0 }, 'replace', take)
    expect(insert.length).toBe(source.length + take.length)
    expect(editAudio(new Float32Array(), rate, range, 'replace', take)).toEqual(take)
  })

  it('fades trim edges, mutes the selection, and leaves the source untouched', () => {
    const initial = source.slice()
    const trim = editAudio(source, rate, range, 'trim')
    expect(trim).toHaveLength(10)
    expect(trim[0]).toBe(0)
    expect(trim[9]).toBe(0)
    expect(trim[4]).toBeCloseTo(0.2)
    const mute = editAudio(source, rate, range, 'silence')
    expect(mute).toHaveLength(30)
    expect(mute.slice(10, 20)).toEqual(new Float32Array(10))
    expect(mute[0]).toBe(1)
    expect(mute[29]).toBe(-1)
    expect(source).toEqual(initial)
  })

  it('keeps all operations finite and non-mutating on short clips', () => {
    const commands: Edit[] = ['cut', 'silence', 'fadeIn', 'fadeOut', 'trim', 'replace']
    for (const cmd of commands) {
      for (const length of [0, 1, 2, 5, 30]) {
        const pcm = source.slice(0, length)
        const result = editAudio(pcm, rate, { start: 0, end: 1 }, cmd, pcm.slice(0, 1))
        expect(result.every((x) => Number.isFinite(x) && Math.abs(x) <= 1)).toBe(true)
        expect(pcm).toEqual(source.slice(0, length))
      }
    }
  })

  it('applies equal power fades only to the selected samples', () => {
    const data = new Float32Array(5).fill(1)
    const part = { start: 0.001, end: 0.004 }
    const fadeIn = editAudio(data, rate, part, 'fadeIn')
    expect(fadeIn[2]).toBeCloseTo(Math.SQRT1_2)
    expect([...fadeIn]).toEqual([1, 0, fadeIn[2], 1, 1])
    expect(editAudio(data, rate, part, 'fadeOut')).toEqual(fadeIn.reverse())
  })
})

describe('waveform display', () => {
  it('rounds elapsed time at the minute boundary', () => {
    expect(formatTime(59.998, 2)).toBe('01:00.00')
    expect(formatTime(67.1, 3)).toBe('01:07.100')
  })

  it('preserves transients across incremental recording updates and buffer changes', () => {
    const data = new Float32Array(4096)
    data[200] = 1
    data[4070] = -1
    const model = new Waveform()
    model.update(data.slice(0, 100))
    model.update(data.slice(0, 3950), true)
    model.update(data, true)
    const heights: number[] = []
    const context = {
      fillStyle: '',
      fillRect: (_x: number, _y: number, _w: number, h: number) => heights.push(h),
    }
    model.draw(context, data, 0, data.length, 4, 128, 'white')
    expect(heights[0]).toBeGreaterThan(40)
    expect(heights[1]).toBe(1)
    expect(heights[3]).toBeGreaterThan(40)
  })
})
