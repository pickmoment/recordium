import { useEffect, useRef, useState } from 'react'
import { Activity, AudioLines, ChartNoAxesColumn, Maximize2, Minimize2, Grid2x2 } from 'lucide-react'
import { Heatmap } from './Heatmap'
import { analyze } from './fft'
import { plot, bands } from './plot'
import { inputHealth } from './inputHealth'
import type { Studio } from '../app/useStudio'
import './spectrum.css'

export function useSignal(s: Studio) {
  const { engine, p, cursor, recording, playing, connected, preview } = s
  const [level, setLevel] = useState(-Infinity)
  const [warning, setWarning] = useState('')
  const [bins, setBins] = useState<Float32Array>(() => new Float32Array(2048).fill(-120))
  const active = !!(playing || recording || connected || preview)
  const at = active ? 0 : cursor
  useEffect(() => {
    setWarning('')
    if (!active) {
      const timeout = setTimeout(() => {
        const out = analyze(p.track.data, at, p.effects)
        setLevel(out.peak)
        setBins(out.bins)
      }, 40)
      return () => clearTimeout(timeout)
    }
    let frame = 0,
      last = 0,
      peak = -Infinity
    const report = inputHealth(performance.now())
    const samples = new Float32Array(4096)
    function tick(t: number) {
      frame = requestAnimationFrame(tick)
      const source = engine.processed
      if (!source || t - last < 36) return
      last = t
      const bins = new Float32Array(source.frequencyBinCount)
      source.getFloatFrequencyData(bins)
      for (let i = 0; i < bins.length; i++) bins[i] = Math.max(-120, bins[i])
      setBins(bins)
      const meter = connected && !playing && !preview ? (engine.raw ?? source) : source
      meter.getFloatTimeDomainData(samples)
      let mx = 0
      for (const v of samples) mx = Math.max(mx, Math.abs(v))
      peak = Math.max(20 * Math.log10(mx), peak - 1.6)
      if (connected && !playing && !preview && !s.paused) {
        const track = engine.inputTrack
        setWarning(report(t, mx, !!track && (track.muted || !track.enabled)))
      }
      setLevel(peak)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [at, active, p.effects, p.track.data, engine, connected, playing, preview, s.paused])
  return { level, bins, active, warning }
}

export function Spectrum({
  bins,
  source,
  active,
  s,
}: {
  bins: Float32Array
  source: string
  active: boolean
  s: Studio
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [line, setLine] = useState(false)
  const [heat, showHeat] = useState(false)
  const [solo, setSolo] = useState<number | null>(null)
  useEffect(() => {
    if (heat || (!s.playing && !s.monitoring)) setSolo(null)
  }, [heat, s.playing, s.monitoring])
  useEffect(() => {
    s.engine.solo(solo === null ? null : [bands[solo][1], bands[solo + 1]?.[1] ?? 20000])
    return () => s.engine.solo(null)
  }, [s.engine, solo])
  const [full, expand] = useState(false)
  const [hover, point] = useState<number | null>(null)
  useEffect(() => {
    const el = canvas.current
    if (!el || heat) return
    const render = () => plot(el, bins, line, hover)
    render()
    const observer = new ResizeObserver(render)
    observer.observe(el)
    return () => observer.disconnect()
  }, [bins, line, hover, heat])
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') expand(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])
  return (
    <section className={'panel spectrum' + (full ? ' enlarged' : '')}>
      <div className="spectrum-head">
        <h2>{heat ? '스펙트로그램' : '주파수 스펙트럼'}</h2>
        <span className="source">
          <i />
          {source}
        </span>
        <div className="chart-types">
          <button
            aria-pressed={!heat && !line}
            title="막대 그래프"
            onClick={() => {
              setLine(false)
              showHeat(false)
            }}
          >
            <ChartNoAxesColumn size={17} />
          </button>
          <button
            aria-pressed={!heat && line}
            title="선 그래프"
            onClick={() => {
              setLine(true)
              showHeat(false)
            }}
          >
            <Activity size={16} />
          </button>
          <button aria-pressed={heat} title="스펙트로그램" onClick={() => showHeat(true)}>
            <Grid2x2 size={15} />
          </button>
        </div>
        <button className="icon" title={full ? '축소' : '스펙트럼 확대'} onClick={() => expand(!full)}>
          {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>
      <div className="chart-area">
        {heat ? (
          <Heatmap p={s.p} bins={bins} active={active} cursor={s.cursor} />
        ) : (
          <canvas
            ref={canvas}
            aria-label="주파수별 음량"
            onPointerMove={(e) => point(e.nativeEvent.offsetX)}
            onPointerLeave={() => point(null)}
          />
        )}
      </div>
      {heat ? (
        <div className="bands">
          작게 <div className="heat-key" /> 크게
        </div>
      ) : (
        <div className="bands">
          {bands.map(([name, hz, color, info], i) => (
            <button
              key={name}
              title={info + ' · ' + hz + '–' + (bands[i + 1]?.[1] ?? 20000) + ' Hz · 이 대역만 듣기'}
              aria-pressed={solo === i}
              onClick={() => {
                if (!s.monitoring && (s.recording || !s.duration)) {
                  s.notify('헤드폰 모니터링을 켜면 이 대역만 들을 수 있습니다.')
                  return
                }
                setSolo(solo === i ? null : i)
                if (!s.playing && !s.monitoring) s.play()
              }}
            >
              <i style={{ background: color }} />
              {name}
              {solo === i ? ' 솔로' : ''}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

export function Meter({ level, source }: { level: number; source: string }) {
  const value = Math.max(0, Math.min(100, ((level + 60) * 100) / 60))
  return (
    <div className="level-meter">
      <div>
        <AudioLines size={15} />
        {source} 레벨 <b className={level >= -1 ? 'hot' : ''}>{level < -60 ? '−∞' : level.toFixed(1)} dB</b>
      </div>
      <div className="led">
        <span style={{ width: 100 - value + '%' }} />
      </div>
      <div className="scale">
        {[-60, -48, -36, -24, -12, 0].map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  )
}
