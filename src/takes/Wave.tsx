import { useLayoutEffect, useRef } from 'react'

export function Wave({ data, level = 1 }: { data: Float32Array; level?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current!
    const draw = () => {
      const scale = Math.min(devicePixelRatio, 2)
      const width = Math.round(canvas.clientWidth * scale)
      const height = Math.round(canvas.clientHeight * scale)
      if (!width || !height) return
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = getComputedStyle(canvas).color
      const perPixel = data.length / width
      const stride = Math.max(1, Math.floor(perPixel / 240))
      for (let x = 0; x < width; x++) {
        let peak = 0
        const stop = Math.min(data.length, Math.ceil((x + 1) * perPixel))
        for (let i = Math.floor(x * perPixel); i < stop; i += stride) peak = Math.max(peak, Math.abs(data[i]))
        const half = Math.max(0.6, Math.min(1, peak * level) * height * 0.47)
        ctx.fillRect(x, height / 2 - half, 1, half * 2)
      }
    }
    draw()
    const obs = new ResizeObserver(draw)
    obs.observe(canvas)
    return () => obs.disconnect()
  }, [data, level])
  return <canvas className="tk-wave" ref={ref} aria-hidden="true" />
}
