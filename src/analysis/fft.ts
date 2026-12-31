import { createVoiceProcessor } from '../audio/dsp'
import { rate } from '../projects/rate'
import type { Effects } from '../audio'

/** In-place radix-2 FFT, Hann window with coherent amplitude correction. */
export function transform(real: Float32Array, imag: Float32Array) {
  const n = real.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const t = real[i]
      real[i] = real[j]
      real[j] = t
    }
  }
  for (let k = 2; k <= n; k *= 2) {
    const re = Math.cos((-2 * Math.PI) / k),
      im = Math.sin((-2 * Math.PI) / k)
    for (let i = 0; i < n; i += k) {
      let c = 1,
        s = 0
      for (let j = i; j < i + k / 2; j++) {
        const l = j + k / 2,
          x = real[l] * c - imag[l] * s,
          y = real[l] * s + imag[l] * c
        real[l] = real[j] - x
        imag[l] = imag[j] - y
        real[j] += x
        imag[j] += y
        const prev = c
        c = c * re - s * im
        s = s * re + prev * im
      }
    }
  }
}

export function analyze(data: Float32Array, seconds: number, effects: Effects) {
  const n = 16384
  const result = new Float32Array(n / 2).fill(-120)
  const start = Math.min(Math.max(0, Math.round(seconds * rate) - n / 2), Math.max(0, data.length - n))
  const frames = data.slice(start, start + rate)
  const dsp = createVoiceProcessor(rate, effects)
  let peak = 0
  for (let i = 0; i < frames.length; i++) {
    frames[i] = dsp(frames[i])
    peak = Math.max(peak, Math.abs(frames[i]))
  }
  const r = new Float32Array(n),
    im = new Float32Array(n)
  for (let i = 0; i < frames.length; i += n / 2) {
    im.fill(0)
    for (let j = 0; j < n; j++) r[j] = (frames[i + j] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / n))
    transform(r, im)
    for (let j = 0; j < result.length; j++)
      result[j] = Math.max(result[j], 20 * Math.log10((Math.hypot(r[j], im[j]) * 4) / n))
  }
  return { bins: result, peak: 20 * Math.log10(peak) }
}
export function level(bins: Float32Array, low: number, high: number) {
  const scale = (bins.length * 2) / rate
  const a = low * scale,
    b = high * scale
  if (b - a < 1) {
    const mid = (a + b) / 2
    const i = Math.floor(mid)
    return bins[i] + ((bins[i + 1] ?? bins[i]) - bins[i]) * (mid - i)
  }
  let max = -120
  for (let i = Math.floor(a); i < b; i++) max = Math.max(bins[i], max)
  return max
}
