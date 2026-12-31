import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Captions,
  ChevronDown,
  ChevronUp,
  Circle,
  FlipHorizontal2,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  PencilLine,
  Play,
  Plus,
  ScrollText,
  Square,
} from 'lucide-react'
import { CueEditor, ScriptEditor } from './Editors'
import { Reader } from './Reader'
import { readingTimeMs, splitScript, type Cue } from './script'
import './prompter.css'

export type PrompterProps = {
  text: string
  onText: (text: string) => void
  recording: boolean
  recordingLine?: number | null
  playing: boolean
  paused: boolean
  cursor: number
  duration: number
  analyser: AnalyserNode | null
  cues: Cue[]
  onCues: (cues: Cue[]) => void
  onSeek: (seconds: number) => void
  onRecord: (lineIndex?: number) => void
  onStop: () => void
}

type Panel = 'read' | 'edit' | 'cue'
type Mode = 'timed' | 'voice' | 'manual'
const preferenceKey = 'recordium.prompter'
const speeds = [0.25, 0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]

function preferences(): { mode: Mode; font: number; speed: number } {
  const defaults = { mode: 'timed' as Mode, font: 28, speed: 1 }
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey) ?? '{}')
    if (['timed', 'manual', 'voice'].includes(saved.mode)) defaults.mode = saved.mode
    if (Number.isInteger(saved.font) && saved.font >= 16 && saved.font <= 72) defaults.font = saved.font
    if (speeds.includes(saved.speed)) defaults.speed = saved.speed
  } catch {
    /* Private browsing may disable storage. */
  }
  return defaults
}

export function Prompter({
  text,
  onText,
  cues,
  onCues,
  recording,
  recordingLine,
  playing,
  paused,
  cursor,
  duration,
  analyser,
  onSeek,
  onRecord,
  onStop,
}: PrompterProps) {
  const lines = useMemo(() => splitScript(text), [text])
  const byLine = useMemo(() => new Map(cues.map((cue) => [cue.line, cue])), [cues])
  const [panel, setPanel] = useState<Panel>('read')
  const [draft, setDraft] = useState<string>()
  const [selected, setSelected] = useState(
    () => cues.find((c) => c.start <= cursor && cursor < c.end)?.line ?? 0,
  )
  const [focus, setFocus] = useState(false)
  const [mirror, setMirror] = useState(false)
  const [defaults] = useState(preferences)
  const [font, setFont] = useState(defaults.font)
  const [speed, setSpeed] = useState(defaults.speed)
  const [mode, setMode] = useState<Mode>(defaults.mode)
  const [rehearsal, setRehearsal] = useState(false)
  const [hold, setHold] = useState(false)
  const previousLine = useRef<number | null>(null)
  const previousCursor = useRef(cursor)
  const wasRecording = useRef(recording)
  const page = !lines.length ? 'edit' : panel
  const lineSession = recording && recordingLine != null
  const index = Math.max(0, Math.min(lines.length - 1, lineSession ? recordingLine : selected))
  const current = byLine.get(index)
  const synced = playing && !!cues.length
  const moving = recording ? !paused && !hold && !lineSession : rehearsal
  const editable = !recording && !playing
  const estimatedTime = useMemo(() => {
    const total = Math.round(lines.reduce((ms, line) => ms + readingTimeMs(line), 0) / (1000 * speed))
    return `약 ${Math.floor(total / 60)}분 ${total % 60}초`
  }, [lines, speed])

  useEffect(() => {
    try {
      localStorage.setItem(preferenceKey, JSON.stringify({ font, speed, mode }))
    } catch {
      /* Keep in-memory settings when storage is unavailable. */
    }
  }, [font, speed, mode])

  useEffect(() => {
    if (recording || playing) {
      setRehearsal(false)
      setHold(false)
      if (recording) setPanel('read')
    }
    if (lineSession) previousLine.current = recordingLine
    if (!recording && previousLine.current != null) {
      const last = previousLine.current
      setSelected(byLine.has(last) ? Math.min(lines.length - 1, last + 1) : last)
      previousLine.current = null
    }
  }, [recording, playing, recordingLine, lineSession, lines.length, byLine])

  useEffect(() => {
    const moved = !wasRecording.current && previousCursor.current !== cursor
    previousCursor.current = cursor
    wasRecording.current = recording
    if ((!synced && !moved) || page !== 'read' || recording) return
    const now = cues.find((cue) => cursor >= cue.start && cursor < cue.end)
    if (now) setSelected(now.line)
  }, [synced, page, cursor, cues, recording])

  useEffect(() => {
    if (!focus) return
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setFocus(false)
      }
    }
    window.addEventListener('keydown', close, true)
    return () => window.removeEventListener('keydown', close, true)
  }, [focus])

  function jump(to: number) {
    setSelected(to)
    const cue = byLine.get(to)
    if (cue && !recording) onSeek(cue.start)
  }

  function switchPanel(target: Panel) {
    setRehearsal(false)
    setPanel(target === page ? 'read' : target)
  }

  const focusTitle = focus ? '집중 모드 종료 (Esc)' : '집중 모드'
  const toggleTitle = moving ? '스크롤 일시정지' : '스크롤 시작'
  const recordLabel = current ? '다시 녹음' : '문장 녹음'
  const shell = (
    <section
      className={'pr-root' + (focus ? ' pr-focus' : '')}
      aria-label="프롬프터"
      onKeyDown={(e) => {
        if (page !== 'read' || lineSession || e.target instanceof HTMLSelectElement) return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          e.stopPropagation()
          jump(Math.max(0, Math.min(lines.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1))))
        }
      }}
    >
      <div className="pr-head">
        <ScrollText size={18} />
        <strong>{page === 'edit' ? '대본 편집' : page === 'cue' ? '자막 편집' : '프롬프터'}</strong>
        {page !== 'edit' && (
          <span className="pr-info">
            {index + 1} / {lines.length}
          </span>
        )}
        <span className="pr-space" />
        {page === 'read' && (
          <>
            <button
              onClick={() => switchPanel('edit')}
              disabled={!editable}
              title="대본 편집"
              aria-label="대본 편집"
            >
              <PencilLine />
              <span>대본 편집</span>
            </button>
            <button
              onClick={() => switchPanel('cue')}
              disabled={!duration || recording}
              title={duration ? '자막 편집 및 내보내기' : '녹음 후 자막을 만들 수 있습니다'}
              aria-label="자막 편집 및 내보내기"
            >
              <Captions />
              <span>자막</span>
            </button>
            <button
              aria-label="좌우 반전"
              title="좌우 반전"
              aria-pressed={mirror}
              onClick={() => setMirror(!mirror)}
            >
              <FlipHorizontal2 />
            </button>
          </>
        )}
        {page === 'cue' && <button onClick={() => setPanel('read')}>돌아가기</button>}
        <button title={focusTitle} aria-label={focusTitle} onClick={() => setFocus(!focus)}>
          {focus ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>

      {page === 'edit' && (
        <ScriptEditor
          text={text}
          draft={draft ?? text}
          setDraft={setDraft}
          cues={cues}
          onCancel={
            lines.length
              ? () => {
                  setDraft(undefined)
                  setPanel('read')
                }
              : undefined
          }
          onSave={(next, mapped) => {
            onText(next)
            if (cues.length) onCues(mapped)
            setDraft(undefined)
            setSelected(0)
            setPanel('read')
          }}
        />
      )}
      {page === 'cue' && (
        <CueEditor
          key={`${index}/${current?.start}/${current?.end}`}
          lines={lines}
          index={index}
          cues={cues}
          cursor={cursor}
          duration={duration}
          onChange={onCues}
          onIndex={setSelected}
        />
      )}
      {page === 'read' && (
        <>
          <Reader
            lines={lines}
            cues={byLine}
            index={index}
            locked={lineSession || synced}
            mirror={mirror}
            font={font}
            speed={speed}
            moving={moving && mode !== 'manual'}
            voice={mode === 'voice' && recording}
            analyser={analyser}
            onIndex={setSelected}
            onJump={jump}
            onFinish={() => {
              setRehearsal(false)
              setHold(true)
            }}
          />
          <div className="pr-bar pr-controls">
            <div className="pr-group">
              <button
                title="이전 문장"
                aria-label="이전 문장"
                disabled={!index || lineSession || synced}
                onClick={() => jump(index - 1)}
              >
                <ChevronUp />
              </button>
              <button
                title="다음 문장"
                aria-label="다음 문장"
                disabled={index >= lines.length - 1 || lineSession || synced}
                onClick={() => jump(index + 1)}
              >
                <ChevronDown />
              </button>
            </div>
            <div className="pr-group">
              <button
                title={toggleTitle}
                aria-label={toggleTitle}
                disabled={lineSession || playing || paused || mode === 'manual'}
                onClick={() => (recording ? setHold(!hold) : setRehearsal(!rehearsal))}
              >
                {moving && mode !== 'manual' ? <Pause /> : <Play />}
              </button>
              <select
                aria-label="스크롤 방식"
                title="음성 모드는 녹음 중 말할 때만 진행합니다. 연습할 때는 일정한 속도로 움직입니다."
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
              >
                <option value="timed">자동</option>
                <option value="voice">음성 감지</option>
                <option value="manual">수동</option>
              </select>
              <select
                aria-label="스크롤 속도"
                title="스크롤 속도"
                disabled={mode === 'manual'}
                value={speed}
                onChange={(e) => setSpeed(+e.target.value)}
              >
                {speeds.map((x) => (
                  <option value={x} key={x}>
                    {x}×
                  </option>
                ))}
              </select>
            </div>
            <div className="pr-group">
              <button
                aria-label="글자 축소"
                title="글자 축소"
                disabled={font <= 16}
                onClick={() => setFont(font - 2)}
              >
                <Minus />
              </button>
              <span aria-label="글자 크기">{font}px</span>
              <button
                aria-label="글자 확대"
                title="글자 확대"
                disabled={font >= 72}
                onClick={() => setFont(font + 2)}
              >
                <Plus />
              </button>
            </div>
            {mode !== 'manual' && (
              <span className="pr-info pr-time" title="전체 대본 예상 시간">
                {estimatedTime}
              </span>
            )}
            <span className="pr-space" />
            {focus && editable && (
              <button onClick={() => onRecord()}>
                <Circle className="pr-dot" /> 연속 녹음
              </button>
            )}
            {recording || (focus && playing) ? (
              <button className="pr-stop" onClick={onStop}>
                <Square />
                {playing ? '재생 정지' : lineSession ? '문장 완료' : '녹음 마치기'}
              </button>
            ) : (
              <button className="pr-record" disabled={playing} onClick={() => onRecord(index)}>
                <Circle className="pr-dot" /> {recordLabel}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )

  return focus ? createPortal(shell, document.body) : shell
}
