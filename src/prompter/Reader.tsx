import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { CircleCheck } from 'lucide-react'
import { readingTimeMs, type Cue } from './script'

type ReaderProps = {
  lines: string[]
  cues: Map<number, Cue>
  index: number
  locked: boolean
  mirror: boolean
  font: number
  speed: number
  moving: boolean
  voice: boolean
  analyser: AnalyserNode | null
  onIndex: (index: number) => void
  onJump: (index: number) => void
  onFinish: () => void
}

/** Find the current sentence by its first baseline, even when text wraps. */
function currentLine(stops: number[], top: number) {
  let lo = 0
  let hi = stops.length - 1
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (stops[mid]! <= top + 1) lo = mid
    else hi = mid - 1
  }
  return lo
}

export function Reader({
  lines,
  cues,
  index,
  locked,
  mirror,
  font,
  speed,
  moving,
  voice,
  analyser,
  onIndex,
  onJump,
  onFinish,
}: ReaderProps) {
  const view = useRef<HTMLDivElement>(null)
  const stops = useRef<number[]>([])
  const selected = useRef(index)
  const finish = useRef(onFinish)
  const jump = useRef(onJump)
  useLayoutEffect(() => {
    finish.current = onFinish
    jump.current = onJump
  }, [onFinish, onJump])

  // The content is padded so the first and last lines can each reach the center.
  useLayoutEffect(() => {
    const el = view.current!
    function measure() {
      const first = (el.firstElementChild as HTMLElement | null)?.offsetTop ?? 0
      stops.current = Array.from(el.children, (row) => (row as HTMLElement).offsetTop - first)
      el.scrollTop = stops.current[selected.current] ?? 0
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [font, lines])

  useLayoutEffect(() => {
    if (index === selected.current) return
    selected.current = index
    view.current!.scrollTop = stops.current[index] ?? 0
  }, [index])

  useEffect(() => {
    if (!moving || !speed || locked) return
    const el = view.current!
    const buffer = voice && analyser ? new Float32Array(analyser.fftSize) : null
    let lastVoice = -Infinity
    let previous = performance.now()
    if (el.scrollTop >= el.scrollHeight - el.clientHeight - 1) el.scrollTop = 0
    let offset = el.scrollTop
    let raf = 0
    function tick(now: number) {
      const dt = Math.min(80, now - previous)
      previous = now
      if (buffer && analyser) {
        analyser.getFloatTimeDomainData(buffer)
        let sum = 0
        for (const v of buffer) sum += v * v
        if (sum / buffer.length > 0.0001) lastVoice = now
      }
      if (!voice || now - lastVoice < 350) {
        // Preserve subpixel progress on browsers rounding scrollTop to CSS pixels.
        if (Math.abs(el.scrollTop - offset) > 1) offset = el.scrollTop
        const max = el.scrollHeight - el.clientHeight
        const i = currentLine(stops.current, offset)
        const height = (stops.current[i + 1] ?? max) - stops.current[i]!
        const ms = readingTimeMs(lines[i]!)
        offset = Math.min(max, offset + (Math.max(height, 1) * dt * speed) / ms)
        el.scrollTop = offset
        if (offset >= max) {
          finish.current()
          return
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [moving, speed, voice, analyser, lines, locked])

  // Audio monitoring updates at frame rate. Rebuild the script only on line changes.
  const rows = useMemo(
    () =>
      lines.map((line, i) => (
        <button
          className="pr-line"
          key={i}
          disabled={locked}
          aria-current={index === i ? 'true' : undefined}
          onClick={() => {
            view.current!.scrollTop = stops.current[i] ?? 0
            jump.current(i)
          }}
        >
          <span className="pr-number">{cues.has(i) ? <CircleCheck /> : String(i + 1).padStart(2, '0')}</span>
          {line}
        </button>
      )),
    [lines, index, cues, locked],
  )

  return (
    <div
      ref={view}
      className={'pr-reader' + (mirror ? ' pr-mirror' : '')}
      style={{ fontSize: font }}
      onScroll={(e) => {
        if (locked || !stops.current.length) return
        const next = currentLine(stops.current, e.currentTarget.scrollTop)
        if (selected.current !== next) {
          selected.current = next
          onIndex(next)
        }
      }}
    >
      {rows}
    </div>
  )
}
