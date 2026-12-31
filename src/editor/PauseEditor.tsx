import { useEffect, useMemo, useRef, useState } from 'react'
import { FoldHorizontal, Play, X } from 'lucide-react'
import { rate, type Track } from '../projects/model'
import type { Range } from './edits'
import { findPauses, scanLevels, shortenPauses } from './pauses'
import { formatTime } from './waveform'
import './pauses.css'

interface Props {
  track: Track
  onApply: (track: Track) => void
  onPreview: (range: Range) => void
  onClose: () => void
}

export function PauseEditor({ track, onApply, onPreview, onClose }: Props) {
  const root = useRef<HTMLDialogElement>(null)
  const [threshold, setThreshold] = useState(-43)
  const [minimum, setMinimum] = useState(0.55)
  const [keep, setKeep] = useState(0.25)
  const [excluded, setExcluded] = useState<Set<number>>(new Set())
  const [visible, setVisible] = useState(50)
  const scan = useMemo(() => scanLevels(track.data, rate), [track.data])
  const found = useMemo(() => findPauses(scan, threshold, minimum, keep), [scan, threshold, minimum, keep])
  const chosen = useMemo(() => found.filter((p) => !excluded.has(p.original.start)), [found, excluded])
  const saved = chosen.reduce((sum, { cut }) => sum + cut.end - cut.start, 0)
  const duration = track.data.length / rate

  useEffect(() => {
    const dialog = root.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  function toggle(start: number) {
    const next = new Set(excluded)
    if (next.has(start)) next.delete(start)
    else next.add(start)
    setExcluded(next)
  }

  return (
    <dialog
      ref={root}
      className="tl-pauses"
      aria-labelledby="tl-pauses-title"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="tl-pauses-body">
        <div className="tl-pauses-title">
          <FoldHorizontal size={19} />
          <h2 id="tl-pauses-title">긴 무음 줄이기</h2>
          <button className="icon" aria-label="닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <p>긴 쉼의 가운데를 덜어냅니다. 앞뒤 목소리를 듣고 줄일 구간을 고르세요.</p>
        <div className="tl-pauses-options">
          <label>
            무음 기준
            <input
              aria-label="무음 기준"
              type="range"
              min={-72}
              max={-20}
              value={threshold}
              onChange={(e) => {
                setThreshold(+e.target.value)
                setExcluded(new Set())
              }}
            />
            <b>{threshold} dB</b>
          </label>
          <label>
            최소 길이
            <input
              aria-label="최소 길이"
              type="range"
              min={0.2}
              max={3}
              step={0.05}
              value={minimum}
              onChange={(e) => {
                setMinimum(+e.target.value)
                setKeep(Math.min(keep, +e.target.value - 0.05))
              }}
            />
            <b>{minimum.toFixed(2)}초</b>
          </label>
          <label>
            남길 길이
            <input
              aria-label="남길 길이"
              type="range"
              min={0.05}
              max={+(minimum - 0.05).toFixed(2)}
              step={0.05}
              value={keep}
              onChange={(e) => setKeep(+e.target.value)}
            />
            <b>{keep.toFixed(2)}초</b>
          </label>
        </div>
        <div className="tl-pauses-summary">
          <span>
            선택 {chosen.length} / {found.length}개
          </span>
          <button
            disabled={!found.length}
            onClick={() =>
              setExcluded(
                chosen.length === found.length ? new Set(found.map((p) => p.original.start)) : new Set(),
              )
            }
          >
            {chosen.length && chosen.length === found.length ? '전체 해제' : '전체 선택'}
          </button>
        </div>
        <div className="tl-pauses-list">
          {found.slice(0, visible).map(({ original }) => (
            <div className="tl-pause-row" key={original.start}>
              <label>
                <input
                  type="checkbox"
                  checked={!excluded.has(original.start)}
                  onChange={() => toggle(original.start)}
                />
                <span>
                  {formatTime(original.start, 2)} – {formatTime(original.end, 2)}
                </span>
                <small>{(original.end - original.start).toFixed(2)}초</small>
              </label>
              <button
                className="icon"
                title="앞뒤 원음 듣기"
                aria-label={formatTime(original.start, 2) + ' 원음 듣기'}
                onClick={() =>
                  onPreview({
                    start: Math.max(0, original.start - 0.35),
                    end: Math.min(duration, original.end + 0.35),
                  })
                }
              >
                <Play size={15} />
              </button>
            </div>
          ))}
          {found.length > visible && (
            <button className="tl-more-pauses" onClick={() => setVisible(visible + 50)}>
              더 보기
            </button>
          )}
          {!found.length && <p>조건에 맞는 무음이 없습니다. 기준을 높이거나 최소 길이를 줄여 보세요.</p>}
        </div>
        <div className="tl-pauses-end">
          <span aria-live="polite">{saved.toFixed(2)}초 단축</span>
          <button onClick={onClose}>취소</button>
          <button
            className="primary"
            disabled={!chosen.length}
            onClick={() => onApply(shortenPauses(track, rate, chosen))}
          >
            적용
          </button>
        </div>
      </div>
    </dialog>
  )
}
