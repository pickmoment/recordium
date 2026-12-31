import { level } from './fft'

const colorStops = [
  [17, 20, 27],
  [31, 40, 72],
  [63, 62, 138],
  [30, 151, 192],
  [69, 226, 183],
  [248, 212, 111],
  [255, 250, 234],
]
export const rows = 180
export const columns = 256
export const windowSeconds = 10
export function heatColumn(bins: Float32Array, out: Uint8ClampedArray, width: number, x: number) {
  for (let row = 0; row < rows; row++) {
    const f = 20000 * Math.pow(40 / 20000, (row + 1) / rows)
    const value = level(bins, f, f * 1.036)
    const position = Math.max(0, Math.min(5.999, (value + 100) / 15))
    const i = Math.floor(position),
      frac = position - i
    const offset = (row * width + x) * 4
    for (let ch = 0; ch < 3; ch++)
      out[offset + ch] = colorStops[i][ch] * (1 - frac) + colorStops[i + 1][ch] * frac
    out[offset + 3] = 255
  }
}
