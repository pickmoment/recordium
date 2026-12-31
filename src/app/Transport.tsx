import { Layers, Pause, Play, SkipBack, SkipForward, Square, Volume2, Mic } from 'lucide-react'
import { formatTime } from '../projects/model'
import type { Studio } from './useStudio'
import { countTakes } from '../takes/library'

export function Transport({ s, takes }: { s: Studio; takes: () => void }) {
  const pause = s.playing || (s.recording && !s.paused)
  const [time, ms] = formatTime(s.cursor).split('.')
  return (
    <div className="transport panel">
      <div className="clock">
        <div className={'digits' + (s.recording ? ' red' : '')}>
          {time}
          <span>.{ms}</span>
        </div>
        <div className="time-sub">
          {s.recording
            ? s.paused
              ? '일시정지'
              : '녹음 중'
            : s.selection
              ? '선택 ' + formatTime(s.selection.end - s.selection.start)
              : '전체 ' + formatTime(s.duration)}
        </div>
      </div>
      <div className="play-buttons">
        <button
          title="처음으로"
          disabled={s.recording || !s.duration}
          onClick={() => {
            s.range(null)
            s.go(0)
          }}
        >
          <SkipBack size={19} fill="currentColor" />
        </button>
        <button
          title={pause ? '일시정지' : '재생'}
          aria-label={pause ? '일시정지' : '재생'}
          onClick={s.play}
          disabled={!s.recording && !s.duration}
        >
          {pause ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
        </button>
        <button
          className={'record' + (s.recording ? ' recording' : '')}
          title={s.recording ? '녹음 종료' : s.selection ? '선택 구간 재녹음 (R)' : '녹음 시작 (R)'}
          aria-label={s.recording ? '녹음 종료' : '녹음 시작'}
          onClick={() => s.record()}
        >
          {s.recording ? <Square size={20} fill="currentColor" /> : <Mic size={25} strokeWidth={2.2} />}
        </button>
        <button title="정지" onClick={s.stop}>
          <Square size={21} fill="currentColor" />
        </button>
        <button
          title="끝으로"
          disabled={s.recording || !s.duration}
          onClick={() => {
            s.range(null)
            s.go(s.duration)
          }}
        >
          <SkipForward size={19} fill="currentColor" />
        </button>
      </div>
      <div className="transport-end">
        <button className="take-btn" title="녹음 테이크 관리" disabled={s.recording} onClick={takes}>
          <Layers size={16} />
          테이크 <b>{countTakes(s.p.takes)}</b>
        </button>
        <button
          className="compact-toggle icon"
          title="보정 전후 비교"
          onClick={() => s.effects({ bypass: !s.p.effects.bypass })}
        >
          <Volume2 size={18} />
        </button>
      </div>
    </div>
  )
}
