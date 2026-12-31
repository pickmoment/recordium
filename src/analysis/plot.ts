import { level } from './fft'

export const bands = [
  ['초저역', 20, '#9a84ff', '진동과 바람 소리'],
  ['저역', 60, '#568aff', '목소리의 무게감'],
  ['중저역', 250, '#3ec9ff', '목소리의 두께와 울림'],
  ['중역', 500, '#47e6c4', '발음과 전달력'],
  ['중고역', 2000, '#a8e783', '선명도와 존재감'],
  ['고역', 6000, '#ffc076', '치찰음과 공기감'],
] as const
const stops = [
  '#a277ff',
  '#867eff',
  '#598eff',
  '#38b8ff',
  '#3fdbf7',
  '#45ebd3',
  '#5be8a8',
  '#aae779',
  '#f3d86c',
  '#ff9c62',
]
function tint(x: number) {
  const scaled = Math.max(0, Math.min(1, x)) * (stops.length - 1)
  const i = Math.floor(scaled),
    f = scaled - i
  const a = parseInt(stops[i].slice(1), 16),
    b = parseInt((stops[i + 1] ?? stops[i]).slice(1), 16)
  return (
    '#' +
    [16, 8, 0]
      .map((shift) =>
        Math.round(((a >> shift) & 255) * (1 - f) + ((b >> shift) & 255) * f)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
export function hz(x: number) {
  return 20 * Math.pow(1000, x)
}
const logX = (x: number) => Math.log10(x / 20) / 3
const ticks = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]
const clamp = (t: number) => Math.max(0, Math.min(t, 1))

export function plot(canvas: HTMLCanvasElement, bins: Float32Array, lines: boolean, hover: number | null) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    dpr = devicePixelRatio || 1
  const ctx = canvas.getContext('2d')
  if (!ctx || w < 120 || h < 50) return
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const left = 40,
    right = w - 19,
    top = 12,
    base = h - 27,
    span = right - left,
    height = base - top
  ctx.font = '11.5px "Pretendard Variable",sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#929aa9'
  ctx.textAlign = 'right'
  ctx.beginPath()
  for (let db = 0; db <= 90; db += 15) {
    const y = top + (height * db) / 90
    if (h < 165 && db % 30) continue
    ctx.moveTo(left, y + 0.5)
    ctx.lineTo(right, y + 0.5)
    ctx.fillText(db === 0 ? '0 dB' : '−' + db, left - 10, y)
  }
  ctx.textAlign = 'center'
  for (const t of ticks) {
    if (w < 520 && [50, 200, 2000, 10000].includes(t)) continue
    const x = left + logX(t) * span
    ctx.moveTo(x, top)
    ctx.lineTo(x, base)
    ctx.fillText(t >= 1000 ? t / 1000 + 'k' : String(t), x, base + 17)
  }
  ctx.strokeStyle = '#30353e'
  ctx.lineWidth = 0.8
  ctx.stroke()
  const count = Math.max(55, Math.round(span / (lines ? 2.2 : 6.3)))
  const step = span / count
  const values = Array.from({ length: count }, (_, i) => level(bins, hz(i / count), hz((i + 1) / count)))
  const points = values.map((v, i) => {
    const avg = (values[i - 1] ?? v) * 0.16 + 0.68 * v + (values[i + 1] ?? v) * 0.16
    return [left + (i + 0.5) * step, base - clamp(1 + avg / 90) * height] as const
  })
  if (lines) {
    const path = new Path2D()
    const stroke = ctx.createLinearGradient(left, 0, right, 0)
    stops.forEach((color, i) => stroke.addColorStop(i / (stops.length - 1), color))
    points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)))
    ctx.strokeStyle = stroke
    ctx.lineWidth = 2
    ctx.stroke(path)
    path.lineTo(right, base)
    path.lineTo(left, base)
    path.closePath()
    ctx.globalAlpha = 0.19
    ctx.fillStyle = stroke
    ctx.fill(path)
    ctx.globalAlpha = 1
  } else {
    for (const [i, [x, y]] of points.entries()) {
      if (y >= base) continue
      const color = tint(i / count)
      const fill = ctx.createLinearGradient(0, y, 0, base)
      fill.addColorStop(0, color)
      fill.addColorStop(0.35, color + 'ce')
      fill.addColorStop(1, color + '36')
      ctx.fillStyle = fill
      const width = Math.max(step * 0.69, 1)
      ctx.beginPath()
      ctx.roundRect(x - width / 2, y, width, base - y, [width / 2, width / 2, 0, 0])
      ctx.fill()
    }
  }
  if (hover !== null && hover >= left && hover <= right) {
    const f = hz((hover - left) / span)
    const db = level(bins, f * 0.99, f * 1.01)
    const band = bands.filter((b) => b[1] <= f).at(-1)!
    ctx.strokeStyle = '#d7e3ed9a'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(hover, top)
    ctx.lineTo(hover, base)
    ctx.stroke()
    const x = Math.max(left, Math.min(right - 137, hover + 10))
    ctx.fillStyle = '#0b0d11f2'
    ctx.beginPath()
    ctx.roundRect(x, top + 2, 139, 48, 6)
    ctx.fill()
    ctx.textAlign = 'left'
    ctx.fillStyle = '#fff'
    ctx.fillText(Math.round(f) + ' Hz    ' + (db <= -100 ? '−∞' : db.toFixed(1)) + ' dB', x + 10, top + 17)
    ctx.fillStyle = band[2]
    ctx.fillText(band[3], x + 10, top + 35)
  }
}
