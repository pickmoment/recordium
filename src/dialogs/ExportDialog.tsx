import { useState } from 'react'
import { Archive, Download } from 'lucide-react'
import { archive, download } from '../projects/archive'
import { formatTime, rate } from '../projects/model'
import { formats, qualityLabel, estimateSize, type Format } from '../export/formats'
import type { DialogProps } from './StudioDialog'

export function ExportDialog({ studio: s, close }: DialogProps) {
  const [format, setFormat] = useState<Format>('wav')
  const [choices, setChoices] = useState<Partial<Record<Format, number>>>({})
  const selected = formats[format]
  const quality = choices[format] ?? selected.initial
  const [part, setPart] = useState(false)
  const [raw, setRaw] = useState(s.p.effects.bypass)
  const [target, setTarget] = useState('')
  const [name, setName] = useState(s.p.name)
  const filename = name.trim().replace(/[<>:"/\\|?*]/g, '_')
  const span = part ? s.selection : null
  const seconds = span ? span.end - span.start : s.duration
  const extension = '.' + format
  const size = estimateSize(seconds, rate, format, quality)
  const disabled = !filename || !!s.busy || s.recording

  function save() {
    void s.task('오디오 내보내는 중', async () => {
      const { exportAudio } = await import('../export')
      const source = s.p.track.data
      const data = span ? source.subarray(Math.round(span.start * rate), Math.round(span.end * rate)) : source
      const output = await exportAudio(
        data,
        rate,
        { ...s.p.effects, bypass: raw },
        format,
        target === '' ? null : +target,
        quality,
      )
      download(output, filename + extension)
      close()
    })
  }
  return (
    <>
      <label className="rd-field">
        파일 이름
        <span className="rd-row">
          <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          <small>{extension}</small>
        </span>
      </label>
      <div className="rd-columns">
        <label className="rd-field">
          파일 형식
          <select value={format} onChange={(e) => setFormat(e.target.value as Format)}>
            {Object.entries(formats).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="rd-field">
          {selected.field}
          <select
            aria-label={selected.field}
            value={quality}
            onChange={(e) => setChoices({ ...choices, [format]: Number(e.target.value) })}
          >
            {selected.options.map((value) => (
              <option key={value} value={value}>
                {qualityLabel(format, value)}
                {value === selected.initial ? ' · 권장' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="rd-field" style={{ gridColumn: '1 / -1' }}>
          범위
          <select value={part ? 'part' : 'all'} onChange={(e) => setPart(e.target.value === 'part')}>
            <option value="all">전체 녹음</option>
            <option value="part" disabled={!s.selection}>
              선택 구간
            </option>
          </select>
        </label>
        <label className="rd-field">
          음성 보정
          <select value={raw ? 'raw' : 'effects'} onChange={(e) => setRaw(e.target.value === 'raw')}>
            <option value="effects">보정 적용</option>
            <option value="raw">보정 없이</option>
          </select>
        </label>
        <label className="rd-field">
          목표 음량
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">현재 음량 유지</option>
            {[-14, -16, -19, -23].map((n) => (
              <option key={n} value={n}>
                {n} LUFS
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>{seconds > 0 ? `${formatTime(seconds)} · 48 kHz 모노 · ${size}` : '녹음된 오디오가 없습니다.'}</p>
      <button className="rd-primary" disabled={disabled || !seconds} onClick={save}>
        <Download /> 오디오 내보내기
      </button>
      <div className="rd-section">
        <span className="rd-fill">
          <strong>프로젝트 백업</strong>
          <small>모든 테이크와 대본, 보정 설정을 포함합니다.</small>
        </span>
        <button
          disabled={disabled}
          onClick={() =>
            void s.task('프로젝트 백업 중', async () => {
              download(archive(s.p), filename + '.recordium')
              close()
            })
          }
        >
          <Archive /> 백업 저장
        </button>
      </div>
    </>
  )
}
