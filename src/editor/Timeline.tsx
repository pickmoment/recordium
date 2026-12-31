import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { FileAudio2, Layers, Mic, Upload } from 'lucide-react'
import type { TakeGroup } from '../takes/library'
import type { Command, Range } from './edits'
import { Toolbar } from './Toolbar'
import { drawRuler, formatTime, RULER_HEIGHT, Waveform } from './waveform'
import './timeline.css'

export interface TimelineProps {
  groups?: TakeGroup[]
  onGroup?: (span: Range) => void
  data: Float32Array
  rate: number
  cursor: number
  selection: Range | null
  onSeek: (seconds: number) => void
  onSelect: (range: Range | null) => void
  recording: boolean
  playing: boolean
  markers: number[]
  onMarkers: (seconds: number[]) => void
  onCommand: (cmd: Command) => void
  canUndo: boolean
  canRedo: boolean
  canPaste?: boolean
  loop: boolean
  trackName?: string
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
type Drag = { anchor: number; pointer: number; x: number; moved: boolean }

export function Timeline(props: TimelineProps) {
  const {
    data,
    rate,
    cursor,
    selection,
    onSeek,
    onSelect,
    recording,
    playing,
    markers,
    onMarkers,
    onCommand,
    trackName,
  } = props
  const lane = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [waveform] = useState(() => new Waveform())
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState({ zoom: 1, start: 0 })
  const duration = data.length / rate
  const total = recording ? Math.max(10, Math.ceil(duration / 10) * 10) : duration || 60
  const maxZoom = clamp(duration / 0.06, 1, 2048)
  const zoom = Math.min(view.zoom, maxZoom)
  const span = total / zoom
  const start = clamp(view.start, 0, total - span)
  const end = start + span
  const relative = (time: number) => (time - start) / span
  const percent = (time: number) => relative(time) * 100 + '%'
  const markerHere = markers.find((time) => Math.abs(time - cursor) < 0.001)
  const markerSorted = [...new Set(markers)].sort((a, b) => a - b)

  useLayoutEffect(() => {
    const element = lane.current!
    const resize = () => setSize({ w: element.clientWidth, h: element.clientHeight })
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()
    return () => observer.disconnect()
  }, [])

  const lastStreaming = useRef(false)
  useLayoutEffect(() => {
    waveform.update(data, recording && lastStreaming.current)
    lastStreaming.current = recording
  }, [data, recording, waveform])

  useLayoutEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')
    if (!ctx || !size.w || size.h < RULER_HEIGHT) return
    const scale = Math.min(window.devicePixelRatio || 1, 3)
    const w = Math.round(size.w * scale)
    const h = Math.round(size.h * scale)
    if (w !== el.width || h !== el.height) {
      el.width = w
      el.height = h
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    drawRuler(ctx, size.w, size.h, start, span)
    const accent = getComputedStyle(el).getPropertyValue('--accent').trim() || '#54e1bc'
    if (data.length) waveform.draw(ctx, data, start * rate, span * rate, size.w, size.h, accent)
  }, [data, rate, size, start, span, waveform])

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element || !size.w) return
    const expected = (start / span) * element.clientWidth
    if (Math.abs(element.scrollLeft - expected) > 1) element.scrollLeft = expected
  }, [size.w, start, span])

  const lastCursor = useRef(cursor)
  useEffect(() => {
    const seeked = cursor !== lastCursor.current
    lastCursor.current = cursor
    if (
      zoom === 1 ||
      (!playing && !recording && !seeked) ||
      drag.current ||
      (cursor >= start && cursor <= end)
    )
      return
    setView({ zoom, start: clamp(cursor - span * 0.12, 0, total - span) })
  }, [cursor, start, span, end, playing, recording, zoom, total])

  const changeZoom = (value: number, anchor?: number) => {
    const fraction = anchor ?? (cursor >= start && cursor <= end ? relative(cursor) : 0.5)
    const next = clamp(value, 1, maxZoom)
    const nextSpan = total / next
    setView({ zoom: next, start: clamp(start + fraction * (span - nextSpan), 0, total - nextSpan) })
  }

  // An explicit non-passive listener lets a trackpad pan a zoomed timeline.
  useEffect(() => {
    const element = lane.current!
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        event.preventDefault()
        const rect = element.getBoundingClientRect()
        changeZoom(zoom * 2 ** (-event.deltaY / 250), (event.clientX - rect.left) / rect.width)
      } else if (zoom > 1 && (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))) {
        event.preventDefault()
        const delta = event.deltaX || event.deltaY
        setView({ zoom, start: clamp(start + (delta * span) / element.clientWidth, 0, total - span) })
      }
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [start, span, zoom, total, maxZoom])

  const timeAt = (x: number) => {
    const rect = lane.current!.getBoundingClientRect()
    return clamp(start + ((x - rect.left) / rect.width) * span, 0, duration)
  }

  const keyboardAnchor = useRef<number | null>(null)
  const pointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.isPrimary || recording || !duration) return
    keyboardAnchor.current = null
    const time = timeAt(e.clientX)
    e.currentTarget.setPointerCapture(e.pointerId)
    const tolerance = ((e.pointerType === 'touch' ? 15 : 6) / size.w) * span
    let anchor = time
    if (selection && Math.abs(selection.start - time) <= tolerance) anchor = selection.end
    else if (selection && Math.abs(selection.end - time) <= tolerance) anchor = selection.start
    else if (e.shiftKey) anchor = cursor
    drag.current = { anchor, pointer: e.pointerId, x: e.clientX, moved: e.shiftKey }
    if (e.shiftKey) extendSelection(e)
  }

  const extendSelection = (e: PointerEvent<HTMLDivElement>) => {
    const active = drag.current
    if (!active || e.pointerId !== active.pointer) return
    if (!active.moved && Math.abs(e.clientX - active.x) < 3) return
    active.moved = true
    const time = timeAt(e.clientX)
    const { anchor } = active
    onSelect(time === anchor ? null : { start: Math.min(anchor, time), end: Math.max(anchor, time) })
  }

  const pointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const active = drag.current
    if (!active || active.pointer !== e.pointerId) return
    extendSelection(e)
    if (!active.moved) {
      onSelect(null)
      onSeek(timeAt(e.clientX))
    }
    drag.current = null
  }

  const selectSegment = (x: number) => {
    if (recording || !duration) return
    const time = timeAt(x)
    const left = markerSorted.findLast((marker) => marker <= time && marker < duration)
    const right = markerSorted.find((marker) => marker > time)
    onSelect({ start: left ?? 0, end: right ?? duration })
  }

  const keySeek = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (recording || !duration) return
    const step = e.altKey ? 1 / rate : 0.01
    const extendLeft = selection && keyboardAnchor.current === selection.end
    const anchor = extendLeft ? selection.end : (selection?.start ?? cursor)
    const from = e.shiftKey ? (extendLeft ? selection.start : (selection?.end ?? cursor)) : cursor
    const targets: Record<string, number> = {
      ArrowLeft: from - step,
      ArrowDown: from - step,
      ArrowRight: from + step,
      ArrowUp: from + step,
      Home: 0,
      End: duration,
      PageDown: from - 1,
      PageUp: from + 1,
    }
    if (!(e.key in targets)) return
    e.preventDefault()
    e.stopPropagation()
    const time = clamp(targets[e.key], 0, duration)
    if (e.shiftKey && time !== anchor) {
      keyboardAnchor.current = anchor
      onSelect({ start: Math.min(time, anchor), end: Math.max(time, anchor) })
    } else {
      keyboardAnchor.current = null
      onSelect(null)
      onSeek(time)
    }
  }

  const removeMarker = (time: number) => onMarkers(markers.filter((m) => m !== time))
  const toggleMarker = () => {
    if (markerHere !== undefined) removeMarker(markerHere)
    else onMarkers([...markers, clamp(cursor, 0, duration)].sort((a, b) => a - b))
  }
  const canSplit = cursor > 0 && cursor < duration && markerHere === undefined

  return (
    <section className="tl-panel" aria-label="타임라인">
      <Toolbar
        {...props}
        width={size.w}
        hasAudio={!!duration}
        canSplit={canSplit}
        markerHere={markerHere !== undefined}
        onMarker={toggleMarker}
        zoom={zoom}
        maxZoom={maxZoom}
        onZoom={changeZoom}
      />
      <div
        className={'tl-lane' + (duration ? ' tl-has-track' : '') + (recording ? ' tl-recording' : '')}
        ref={lane}
        onPointerDown={pointerDown}
        onPointerMove={extendSelection}
        onPointerUp={pointerUp}
        onLostPointerCapture={() => {
          drag.current = null
        }}
        onDoubleClick={(e) => selectSegment(e.clientX)}
        role="group"
        aria-label="파형 편집기. 드래그하여 구간을 선택하고 두 번 클릭하여 한 구간 전체를 선택하세요."
      >
        <div className="tl-track-bg" />
        <canvas
          ref={canvas}
          tabIndex={duration && !recording ? 0 : -1}
          role="slider"
          aria-label="타임라인 재생 위치"
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={clamp(cursor, 0, duration)}
          aria-valuetext={formatTime(cursor, 3)}
          onKeyDown={keySeek}
        />
        {trackName && duration > 0 && (
          <span className="tl-clip-label">
            <Mic size={12} strokeWidth={1.8} />
            <span>{trackName}</span>
          </span>
        )}
        {props.groups?.map(({ id, title, region, items }) => {
          if (!region || region.end <= start || region.start >= end) return null
          if (
            region.start === 0 &&
            Math.abs(region.end - duration) < 1 / rate &&
            items.length === 1 &&
            !items[0].snapshot
          )
            return null
          const width = ((Math.min(region.end, end) - Math.max(region.start, start)) * size.w) / span
          return (
            <button
              key={id}
              type="button"
              className="tl-take"
              style={{ left: percent(Math.max(region.start, start)), width: Math.max(12, width) }}
              title={
                title +
                ' · ' +
                formatTime(region.start, 2) +
                ' – ' +
                formatTime(region.end, 2) +
                ' · 테이크 비교'
              }
              aria-label={title + ' 테이크 비교'}
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onClick={() => props.onGroup?.(region)}
            >
              <Layers size={12} />
              {width > 40 && items.length}
              {width > 97 && ' · ' + title}
            </button>
          )
        })}
        {markerSorted.map((time, i) =>
          time < start || time > end ? null : (
            <span key={time} className="tl-marker" style={{ left: percent(time) }}>
              <button
                type="button"
                disabled={recording}
                title={'마커 ' + (i + 1) + ' · ' + formatTime(time, 2) + ' (우클릭으로 삭제)'}
                style={relative(time) * size.w > size.w - 22 ? { transform: 'translateX(-100%)' } : undefined}
                aria-label={'마커 ' + (i + 1) + ' 이동'}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  onSelect(null)
                  onSeek(time)
                }}
                onDoubleClick={(e) => e.stopPropagation()}
                onContextMenu={(e) => {
                  e.preventDefault()
                  removeMarker(time)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Delete' || e.key === 'Backspace') {
                    e.stopPropagation()
                    removeMarker(time)
                  }
                }}
              >
                {i + 1}
              </button>
            </span>
          ),
        )}
        {!recording && selection && selection.end >= start && selection.start <= end && (
          <div
            className="tl-selection"
            style={{
              left: percent(selection.start),
              width: ((selection.end - selection.start) * 100) / span + '%',
            }}
          >
            <span>{formatTime(selection.end - selection.start, 2)}</span>
          </div>
        )}
        {cursor >= start && cursor <= end && (
          <div className="tl-cursor" style={{ left: 'clamp(0px,' + percent(cursor) + ',100% - 2px)' }} />
        )}
        {!duration && !recording && (
          <button className="tl-import" type="button" onClick={() => onCommand('import')}>
            <FileAudio2 size={19} strokeWidth={1.7} />
            녹음하거나 오디오 가져오기
            <Upload size={14} />
          </button>
        )}
      </div>
      {zoom > 1 && (
        <div
          className="tl-scroll"
          ref={scroller}
          onScroll={(e) => {
            const next = (e.currentTarget.scrollLeft * span) / e.currentTarget.clientWidth
            if (Math.abs(next - start) > span / e.currentTarget.clientWidth) setView({ zoom, start: next })
          }}
        >
          <div style={{ width: zoom * 100 + '%' }} />
        </div>
      )}
    </section>
  )
}
