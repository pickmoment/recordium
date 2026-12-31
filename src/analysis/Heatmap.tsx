import { useRef, useEffect } from 'react'
import { rate, formatTime, type Project } from '../projects/model'
import { rows, columns, windowSeconds, heatColumn } from './heat'

export function Heatmap({
  p,
  bins,
  cursor,
  active,
}: {
  p: Project
  bins: Float32Array
  cursor: number
  active: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const duration = p.track.data.length / rate
  const start = active ? 0 : Math.min(Math.max(0, cursor - 2), Math.max(0, duration - windowSeconds))
  const end = Math.min(duration, start + windowSeconds)
  useEffect(() => {
    if (active) return
    const canvas = ref.current!
    const worker = new Worker(new URL('./heat.worker.ts', import.meta.url), { type: 'module' })
    const pcm = p.track.data.slice(Math.round(start * rate), Math.round(end * rate))
    worker.onmessage = ({ data }) =>
      canvas.getContext('2d')!.putImageData(new ImageData(data, columns, rows), 0, 0)
    worker.postMessage({ pcm, rate, effects: p.effects }, [pcm.buffer])
    return () => worker.terminate()
  }, [p.track.data, p.effects, start, end, active])
  useEffect(() => {
    if (!active) return
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(1, rows)
    heatColumn(bins, image.data, 1, 0)
    ctx.drawImage(canvas, -1, 0)
    ctx.putImageData(image, columns - 1, 0)
  }, [bins, active])
  return (
    <div className="heat">
      <canvas ref={ref} height={rows} width={columns} aria-label="시간별 주파수 분포" />
      {[20000, 5000, 1000, 250, 40].map((f) => (
        <span key={f} style={{ top: (100 * Math.log(20000 / f)) / Math.log(500) + '%' }}>
          {f >= 1000 ? f / 1000 + 'k' : f}
        </span>
      ))}
      <div>
        <span>{active ? '이전' : formatTime(start)}</span>
        <span>{active ? '지금' : formatTime(end)}</span>
      </div>
    </div>
  )
}
