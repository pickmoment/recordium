const BLOCK = 128
export type Peaks = { values: Int16Array; peak: number }
const cache = new WeakMap<Float32Array, Peaks>()
export function restorePeaks(data: Float32Array, peaks?: Peaks) {
  if (
    peaks?.values instanceof Int16Array &&
    peaks.values.length === 2 * Math.ceil(data.length / BLOCK) &&
    Number.isFinite(peaks.peak)
  )
    cache.set(data, peaks)
}

export function getPeaks(data: Float32Array) {
  if (!cache.has(data)) new Waveform().update(data)
  return cache.get(data)!
}
export const RULER_HEIGHT = 28

/** Min/max pairs retain transient peaks that simple downsampling would miss. */
export class Waveform {
  private pairs = new Float32Array(0)
  private length = 0
  private peak = 0

  update(data: Float32Array, append = false) {
    const offset = append && data.length >= this.length ? Math.floor(this.length / BLOCK) : 0
    const size = 2 * Math.ceil(data.length / BLOCK)
    if (size > this.pairs.length || (!append && size * 4 < this.pairs.length)) {
      const next = new Float32Array(append ? size * 2 : size)
      if (offset) next.set(this.pairs.subarray(0, 2 * offset))
      this.pairs = next
    }
    const stored = !append && cache.get(data)
    if (stored) {
      const scale = stored.peak / 32767
      for (let i = 0; i < size; i++) this.pairs[i] = stored.values[i] * scale
      this.peak = stored.peak
      this.length = data.length
      return
    }
    if (!offset) this.peak = 0
    for (let block = offset; block < size / 2; block++) {
      const stop = Math.min(data.length, (block + 1) * BLOCK)
      let min = 0
      let max = 0
      for (let i = block * BLOCK; i < stop; i++) {
        if (data[i] < min) min = data[i]
        if (data[i] > max) max = data[i]
      }
      this.pairs[2 * block] = min
      this.pairs[2 * block + 1] = max
      this.peak = Math.max(this.peak, -min, max)
    }
    this.length = data.length
    if (!append) {
      const scale = 32767 / (this.peak || 1)
      const values = new Int16Array(size)
      for (let i = 0; i < size; i++) values[i] = Math.round(this.pairs[i] * scale)
      cache.set(data, { values, peak: this.peak })
    }
  }

  draw(
    ctx: Pick<CanvasRenderingContext2D, 'fillRect' | 'fillStyle'>,
    data: Float32Array,
    offset: number,
    span: number,
    width: number,
    height: number,
    color: string,
  ) {
    const samplesPerPixel = span / width
    const usePairs = samplesPerPixel >= BLOCK * 3
    const stride = usePairs ? BLOCK : 1
    // Vertical zoom affects only the display, never the underlying PCM.
    const amplitude = ((height - RULER_HEIGHT) * 0.455) / Math.max(0.18, this.peak)
    const mid = Math.floor((RULER_HEIGHT + height) / 2)
    ctx.fillStyle = color
    for (let x = 0; x < width; x++) {
      const start = Math.floor((offset + x * samplesPerPixel) / stride)
      const end = Math.min(
        Math.ceil(data.length / stride),
        Math.max(start + 1, Math.floor((offset + (x + 1) * samplesPerPixel) / stride)),
      )
      if (start >= end) break
      let min = 0
      let max = 0
      if (usePairs) {
        for (let i = start; i < end; i++) {
          min = Math.min(min, this.pairs[2 * i])
          max = Math.max(max, this.pairs[2 * i + 1])
        }
      } else {
        for (let i = start; i < end; i++) {
          min = Math.min(min, data[i])
          max = Math.max(max, data[i])
        }
      }
      const up = Math.round(max * amplitude)
      const down = Math.round(-min * amplitude)
      ctx.fillRect(x, mid - up, 1, 1 + up + down)
    }
  }
}

export function formatTime(seconds: number, digits = 0) {
  const scale = 10 ** digits
  const units = Math.round(seconds * scale)
  const minutes = Math.floor(units / (60 * scale))
  const secs = ((units % (60 * scale)) / scale).toFixed(digits)
  return String(minutes).padStart(2, '0') + ':' + secs.padStart(digits === 0 ? 2 : 3 + digits, '0')
}

const steps = [
  0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800,
  3600,
]

export function drawRuler(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  start: number,
  span: number,
) {
  const px = width / span
  const step = steps.find((t) => t * px >= 70) ?? Math.ceil(70 / px)
  const minor = step / 5
  const digits = Math.max(0, -Math.floor(Math.log10(step)))
  ctx.font = '11px ui-monospace, Consolas, monospace'
  ctx.textBaseline = 'middle'
  for (let i = Math.ceil(start / minor); i <= (start + span) / minor; i++) {
    const x = Math.round((minor * i - start) * px)
    const major = i % 5 === 0
    if (major) {
      const label = formatTime(i * minor, digits)
      const w = ctx.measureText(label).width
      ctx.fillStyle = '#929ba8'
      if (x < width - w / 2 || x === width) {
        ctx.fillText(label, Math.max(2, Math.min(width - w - 2, x - w / 2)), 10)
      }
      ctx.fillStyle = 'rgba(176,207,211,.105)'
      ctx.fillRect(x, RULER_HEIGHT, 1, height - RULER_HEIGHT)
    }
    ctx.fillStyle = major ? '#59646c' : '#363d46'
    ctx.fillRect(x, RULER_HEIGHT, 1, major ? -7 : -4)
  }
}
