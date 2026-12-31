import { useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Crosshair, FileUp, Trash2 } from 'lucide-react'
import { remapCues, saveCaptions, splitScript, type Cue } from './script'

type ScriptProps = {
  text: string
  draft: string
  setDraft: (value: string) => void
  cues: Cue[]
  onSave: (text: string, cues: Cue[]) => void
  onCancel?: () => void
}

export function ScriptEditor({ text, draft, setDraft, cues, onSave, onCancel }: ScriptProps) {
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const next = splitScript(draft)
  const mapped = remapCues(splitScript(text), next, cues)
  const missing = cues.length - mapped.length

  return (
    <div className="pr-edit">
      <textarea
        aria-label="녹음 대본"
        autoFocus
        spellCheck={false}
        placeholder={
          '읽을 대본을 입력하거나 붙여 넣으세요.\n문장 끝이나 줄바꿈을 기준으로 나누어 녹음할 수 있어요.'
        }
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') onCancel?.()
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && next.length) onSave(draft, mapped)
        }}
      />
      {missing > 0 && (
        <small className="pr-warning">
          변경한 문장 {missing}개의 자막 연결이 해제됩니다. 녹음은 그대로 유지됩니다.
        </small>
      )}
      {error && (
        <small role="alert" className="pr-warning">
          {error}
        </small>
      )}
      <div className="pr-bar">
        <input
          ref={picker}
          type="file"
          accept=".txt,text/plain"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              const imported = await file.text()
              setDraft([draft, imported].filter(Boolean).join('\n'))
              setError('')
            } catch {
              setError('텍스트 파일을 읽을 수 없습니다.')
            }
          }}
        />
        <button type="button" onClick={() => picker.current?.click()}>
          <FileUp /> TXT 추가
        </button>
        <span className="pr-info">{next.length}문장</span>
        <span className="pr-space" />
        {onCancel && <button onClick={onCancel}>취소</button>}
        <button className="pr-primary" disabled={!next.length} onClick={() => onSave(draft, mapped)}>
          <Check /> 대본 적용
        </button>
      </div>
    </div>
  )
}

type CueProps = {
  lines: string[]
  index: number
  cues: Cue[]
  cursor: number
  duration: number
  onChange: (cues: Cue[]) => void
  onIndex: (i: number) => void
}

function seconds(n: number) {
  return String(Math.round(n * 1000) / 1000)
}

export function CueEditor({ lines, index, cues, duration, cursor, onChange, onIndex }: CueProps) {
  const cue = cues.find((c) => c.line === index)
  const [start, setStart] = useState(seconds(cue?.start ?? cursor))
  const [end, setEnd] = useState(seconds(cue?.end ?? Math.min(cursor + 3, duration)))
  const valid = start !== '' && end !== '' && +start >= 0 && +end > +start && +end <= +seconds(duration)
  const others = cues.filter((c) => c.line !== index)

  function field(label: string, value: string, setter: (s: string) => void) {
    const title = `${label}을 현재 재생 위치로 지정`
    return (
      <div className="pr-field">
        <label>
          {label}
          <input
            type="number"
            min={0}
            max={seconds(duration)}
            step="0.001"
            value={value}
            onChange={(e) => setter(e.target.value)}
          />
          초
        </label>
        <button title={title} aria-label={title} onClick={() => setter(seconds(cursor))}>
          <Crosshair />
        </button>
      </div>
    )
  }
  return (
    <div className="pr-cue" onKeyDown={(e) => e.stopPropagation()}>
      <div className="pr-cue-title">
        <button aria-label="이전 문장" disabled={!index} onClick={() => onIndex(index - 1)}>
          <ChevronLeft />
        </button>
        <strong>
          {index + 1}. {lines[index]}
        </strong>
        <button
          aria-label="다음 문장"
          disabled={index === lines.length - 1}
          onClick={() => onIndex(index + 1)}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="pr-fields">
        {field('시작', start, setStart)}
        {field('끝', end, setEnd)}
        {cue && (
          <button title="자막 연결 해제" aria-label="자막 연결 해제" onClick={() => onChange(others)}>
            <Trash2 />
          </button>
        )}
        <button
          className="pr-primary"
          disabled={!valid}
          onClick={() =>
            onChange([...others, { line: index, start: +start, end: +end }].sort((a, b) => a.start - b.start))
          }
        >
          <Check /> 구간 저장
        </button>
      </div>
      <small className={valid ? 'pr-info' : 'pr-warning'}>
        {valid
          ? '타임라인에서 위치를 고른 후 조준 아이콘을 누르면 시간이 입력됩니다.'
          : `0초부터 ${seconds(duration)}초 사이에 시작과 끝을 지정하세요.`}
      </small>
      <div className="pr-bar">
        <span className="pr-info">저장된 자막 {cues.length}개</span>
        <span className="pr-space" />
        {(['srt', 'vtt'] as const).map((format) => (
          <button key={format} onClick={() => saveCaptions(lines, cues, format)} disabled={!cues.length}>
            {format.toUpperCase()} 저장
          </button>
        ))}
      </div>
    </div>
  )
}
