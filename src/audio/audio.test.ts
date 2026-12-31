import { describe, expect, it } from 'vitest'
import { recommendations } from './calibration'
import { createVoiceProcessor } from './dsp'
import { defaultEffects, presets, type Effects } from './effects'
import { encodeWav, renderAudio } from './export'
import { detectHum } from './hum'

const rate = 48000
const neutral = { ...presets['원본'], bypass: false }

function tone(hz: number, level: number, options: Partial<Effects>) {
  const process = createVoiceProcessor(rate, { ...neutral, ...options })
  let power = 0
  for (let i = 0; i < rate; i++) {
    const output = process(level * Math.sin((i * 2 * Math.PI * hz) / rate))
    if (i >= rate / 2) power += output * output
  }
  return Math.sqrt((power * 2) / rate)
}

describe('mono audio engine', () => {
  it('bypasses processing without sharing the source buffer', async () => {
    const original = new Float32Array([1.2, -1.3, 0.75])
    const effects = { ...defaultEffects, bypass: true }
    const process = createVoiceProcessor(rate, effects)
    expect(original.map(process)).toEqual(original)
    const rendered = await renderAudio(original, rate, effects)
    expect(rendered).toEqual(original)
    expect(rendered.buffer).not.toBe(original.buffer)
  })

  it('suppresses rumble, loud peaks, hiss and background noise', () => {
    expect(tone(25, 0.2, { highpass: 100 })).toBeLessThan(0.015)
    expect(tone(440, 0.2, { highpass: 100 })).toBeGreaterThan(0.13)
    expect(tone(11000, 0.2, { deess: 100 })).toBeLessThan(0.08)
    expect(tone(1000, 0.0005, { noise: 100 })).toBeLessThan(0.00005)
    expect(tone(440, 0.9, { compression: 80 })).toBeLessThan(0.4)
    expect(tone(3000, 0.1, { presence: 6 })).toBeCloseTo(0.141, 2)
    const process = createVoiceProcessor(rate, { ...defaultEffects, gain: 30 })
    for (const input of [2, -4, 0.8, 0, 0.6]) expect(Math.abs(process(input))).toBeLessThanOrEqual(0.961)
  })

  it.each([50, 60] as const)(
    'attenuates %i Hz and its first two harmonics while preserving other speech bands',
    (hum) => {
      for (const multiple of [1, 2, 3]) expect(tone(hum * multiple, 0.2, { hum })).toBeLessThan(0.003)
      expect(tone(135, 0.2, { hum })).toBeGreaterThan(0.13)
      expect(tone(hum, 0.2, {})).toBeGreaterThan(0.14)
    },
  )
})

describe('calibration', () => {
  const quiet = { rms: 0.001, peak: 0.003, rumble: 1, body: 0, speech: 0.1, treble: 0 }
  const voice = { ...quiet, rms: 0.15, peak: 0.7, speech: 1 }
  const room = Array(20).fill(quiet)
  const reading = Array(35).fill(voice)

  it('rejects sparse, invalid, noise-only and clipped measurements', () => {
    expect(() => recommendations([], [])).toThrow()
    expect(() => recommendations([quiet], reading)).toThrow()
    expect(() => recommendations(room, room)).toThrow()
    expect(() =>
      recommendations(
        room,
        reading.map(() => ({ ...voice, peak: NaN })),
      ),
    ).toThrow()
    expect(() => recommendations(room, [...room, voice])).toThrow()
    expect(() =>
      recommendations(
        room,
        reading.map(() => ({ ...voice, speech: 0.0001 })),
      ),
    ).toThrow()
    expect(() =>
      recommendations(
        room,
        reading.map(() => ({ ...voice, peak: 1 })),
      ),
    ).toThrow()
  })

  it('recommends stronger de-essing for bright voices', () => {
    const result = recommendations(room, reading)
    expect(result.highpass).toBe(95)
    expect(
      recommendations(
        room,
        reading.map(() => ({ ...voice, treble: 0.25 })),
      ).deess,
    ).toBeGreaterThan(result.deess!)
  })

  it.each([50, 60] as const)('identifies sustained %i Hz hum against local shoulders', (hum) => {
    const width = rate / 32768
    const bins = new Float32Array(256).fill(-95)
    const index = Math.round(hum / width)
    bins[index] = -55
    expect(detectHum(bins, width)).toBe(hum)
    expect(detectHum(bins, rate / 4096)).toBe(0)
    bins[index + 4] = -58
    expect(detectHum(bins, width)).toBe(0)
    bins.fill(-95)
    bins[Math.round((2 * hum) / width)] = -50
    bins[Math.round((3 * hum) / width)] = -60
    expect(detectHum(bins, width)).toBe(hum)
    const intermittent = room.map((frame, index) => ({ ...frame, hum: index < 8 ? hum : 0 }))
    expect(recommendations(intermittent, reading).hum).toBe(0)
    expect(
      recommendations(
        room.map((frame) => ({ ...frame, hum })),
        reading,
      ).hum,
    ).toBe(hum)
  })
})

describe('WAV export', () => {
  it.each([16, 24, 32] as const)(
    'writes a correctly padded %i-bit WAV including full-scale samples',
    async (depth) => {
      const data = new Float32Array([-1, 0, 1])
      const bytes = new DataView(await encodeWav(data, rate, depth).arrayBuffer())
      const start = depth === 32 ? 56 : 44
      expect(bytes.getUint32(4, true)).toBe(bytes.byteLength - 8)
      expect(bytes.getUint16(20, true)).toBe(depth === 32 ? 3 : 1)
      expect(bytes.getUint32(24, true)).toBe(rate)
      expect(bytes.getUint16(34, true)).toBe(depth)
      expect(bytes.getUint32(start - 4, true)).toBe((3 * depth) / 8)
      expect(bytes.byteLength % 2).toBe(0)
      if (depth === 32) {
        expect(bytes.getFloat32(start, true)).toBe(-1)
        expect(bytes.getFloat32(start + 8, true)).toBe(1)
      } else {
        expect(bytes.getInt8(start + depth / 8 - 1)).toBe(-128)
        expect(bytes.getInt8(start + (3 * depth) / 8 - 1)).toBe(127)
      }
    },
  )
})
