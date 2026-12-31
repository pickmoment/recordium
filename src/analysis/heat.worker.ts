import { createVoiceProcessor } from '../audio/dsp'
import type { Effects } from '../audio/effects'
import { transform } from './fft'
import { columns, rows, heatColumn } from './heat'

self.onmessage = ({ data }: { data: { pcm: Float32Array; rate: number; effects: Effects } }) => {
  const { pcm, rate, effects } = data
  const process = createVoiceProcessor(rate, effects)
  for (let i = 0; i < pcm.length; i++) pcm[i] = process(pcm[i])
  const pixels = new Uint8ClampedArray(columns * rows * 4)
  const n = 4096
  const real = new Float32Array(n),
    imag = new Float32Array(n)
  const hann = Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
  for (let frame = 0; frame < columns; frame++) {
    const from = Math.floor((frame * pcm.length) / columns - n / 2)
    imag.fill(0)
    for (let i = 0; i < n; i++) real[i] = (pcm[from + i] ?? 0) * hann[i]
    transform(real, imag)
    for (let j = 0; j < n / 2; j++)
      real[j] = 20 * Math.log10(Math.max(1e-7, (Math.hypot(real[j], imag[j]) * 4) / n))
    heatColumn(real.subarray(0, n / 2), pixels, columns, frame)
  }
  self.postMessage(pixels, { transfer: [pixels.buffer] })
}
