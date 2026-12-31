import { expect, it } from 'vitest'
import { encode } from './encode'
import { estimatedPeak, integratedLufs, normalize } from './loudness'

const rate = 48000
function sine(amplitude = 0.1, frequency = 1000) {
  return Float32Array.from(
    { length: rate },
    (_, i) => amplitude * Math.sin((2 * Math.PI * i * frequency) / rate),
  )
}

it('measures a mono 1 kHz reference tone at about -23 LUFS and gates long silence', () => {
  const pcm = sine()
  expect(integratedLufs(pcm, rate)).toBeCloseTo(-23, 0)
  const padded = new Float32Array(rate * 20)
  for (let second = 2; second < 12; second++) padded.set(pcm, second * rate)
  expect(Math.abs(integratedLufs(padded, rate) - integratedLufs(pcm, rate))).toBeLessThan(0.2)
})

it('reaches the selected target up to the peak ceiling and leaves silence alone', () => {
  const pcm = sine()
  normalize(pcm, rate, -16)
  expect(integratedLufs(pcm, rate)).toBeCloseTo(-16, 3)
  normalize(pcm, rate, -1)
  expect(estimatedPeak(pcm)).toBeCloseTo(10 ** (-1 / 20), 4)
  const silence = new Float32Array(100)
  normalize(silence, rate, -16)
  expect(silence.every((x) => x === 0)).toBe(true)
})

it('detects intersample peaks and handles short clips', () => {
  const pcm = Float32Array.from({ length: 1024 }, (_, i) => (i % 4 < 2 ? 0.8 : -0.8))
  expect(estimatedPeak(pcm)).toBeGreaterThan(1)
  expect(Number.isFinite(integratedLufs(pcm, rate))).toBe(true)
})

it('encodes a playable MP3 frame stream, including its final partial frame', async () => {
  const blob = await encode({ pcm: sine(), format: 'mp3', rate, targetLUFS: null })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  expect(blob.type).toBe('audio/mpeg')
  expect(blob.size).toBeGreaterThan(23000)
  expect(bytes[0]).toBe(255)
  expect(bytes[1] & 0xe0).toBe(0xe0)
})

it('applies the chosen bitrate to encoded bytes and rejects invalid settings', async () => {
  const job = { pcm: sine(), format: 'mp3' as const, rate, targetLUFS: null }
  const low = await encode({ ...job, quality: 96 })
  const high = await encode({ ...job, quality: 320 })
  expect(high.size).toBeGreaterThan(low.size * 3)
  await expect(encode({ ...job, quality: 101 })).rejects.toThrow()
  await expect(encode({ ...job, format: 'flac', quality: 32 })).rejects.toThrow()
})

it('sets 24-bit FLAC sample count, including an incomplete last block', async () => {
  const pcm = sine().slice(0, 47183)
  const blob = await encode({ pcm, rate, format: 'flac', targetLUFS: null })
  const header = new DataView(await blob.slice(0, 42).arrayBuffer())
  expect(header.getUint32(22)).toBe(pcm.length)
  expect(((header.getUint16(20) >> 4) & 31) + 1).toBe(24)
  expect(header.getUint32(18) >>> 12).toBe(rate)
})
