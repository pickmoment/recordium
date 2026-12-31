import { useEffect, useState } from 'react'
import { HardDrive, Headphones, Mic, SlidersHorizontal } from 'lucide-react'
import type { DialogProps } from './StudioDialog'

function displayBytes(bytes: number) {
  if (bytes < 1e5) return Math.ceil(bytes / 1000) + ' KB'
  return bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : (bytes / 1e6).toFixed(1) + ' MB'
}

export function Settings({ studio: s, close }: DialogProps) {
  const [usage, setUsage] = useState<StorageEstimate>()
  const [calibrating, calibrate] = useState(false)
  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then(setUsage)
      .catch(() => {})
  }, [])
  if (calibrating) return <Calibration studio={s} close={close} />
  const sources = s.sources ?? []
  const bytes = sources.reduce((total, source) => total + source.bytes, 0)
  const rawBytes = sources.reduce((total, source) => total + source.frames * 4, 0)
  const saving = rawBytes ? Math.round(100 * (1 - bytes / rawBytes)) : 0
  const formats = new Set(
    sources.map((source) => (source.encoding.format === 'flac24' ? 'FLAC 24비트' : 'Float32 PCM')),
  )
  const disabled = s.recording || !!s.busy
  return (
    <>
      <div className="rd-field">
        <label htmlFor="rd-input">마이크 입력</label>
        <div className="rd-row">
          <select id="rd-input" value={s.device} disabled={disabled} onChange={(e) => s.mic(e.target.value)}>
            <option value="">시스템 기본 마이크</option>
            {s.devices.map((device, i) => (
              <option value={device.deviceId} key={device.deviceId}>
                {device.label || `마이크 ${i + 1}`}
              </option>
            ))}
          </select>
          <button onClick={() => s.mic()} disabled={disabled}>
            <Mic /> {s.connected ? '연결 해제' : '연결'}
          </button>
        </div>
        <small>
          {s.connected ? '입력 연결됨 · 48 kHz 모노' : '마이크 사용을 허용하면 입력 장치 목록이 표시됩니다.'}
        </small>
      </div>
      <div className="rd-field">
        <label className="rd-toggle">
          <input type="checkbox" checked={s.monitoring} onChange={s.monitor} disabled={!!s.busy} />
          <Headphones size={16} /> 입력 모니터링
        </label>
        <small>울림을 방지하려면 헤드폰을 착용한 뒤 켜세요.</small>
      </div>
      <div className="rd-field">
        <label className="rd-toggle">
          <input
            type="checkbox"
            checked={s.preroll}
            disabled={disabled}
            onChange={(e) => s.setPreroll(e.target.checked)}
          />{' '}
          재녹음 전 앞부분 2초 재생
        </label>
        <small>기존 목소리의 속도와 높이를 들으며 준비할 수 있습니다.</small>
      </div>
      <button disabled={disabled} onClick={() => calibrate(true)}>
        <SlidersHorizontal /> 마이크 자동 보정
      </button>
      <div className="rd-field">
        <strong>현재 마이크의 음성 설정</strong>
        <div className="rd-row">
          <button className="rd-fill" onClick={() => s.saveProfile(s.p.effects)}>
            설정 저장
          </button>
          <button
            className="rd-fill"
            disabled={!s.profile}
            onClick={() => {
              if (s.profile) s.effects(s.profile)
              close()
            }}
          >
            불러오기
          </button>
        </div>
      </div>
      <div className="rd-section">
        <HardDrive size={18} />
        <div className="rd-fill">
          <strong>브라우저 저장 공간</strong>
          <small>
            {usage?.quota
              ? `${displayBytes(usage.usage ?? 0)} 사용 중 · 예상 한도 ${displayBytes(usage.quota)}`
              : '이 브라우저에서 저장 공간을 확인할 수 없습니다.'}
          </small>
          {sources.length > 0 && (
            <small>
              이 프로젝트의 원본 {sources.length}개 · {[...formats].join(' / ')} · {displayBytes(bytes)}
              {saving > 0 && ` (Float32 대비 ${saving}% 절약)`}
            </small>
          )}
          <small>사이트 데이터를 지우기 전에 프로젝트를 백업하세요.</small>
        </div>
      </div>
    </>
  )
}

export function Calibration({ studio: s, close }: DialogProps) {
  return (
    <>
      <p>
        주변 소음과 목소리를 약 8초간 측정해 음성 보정 설정을 조정합니다. 측정용 음성은 저장하지 않습니다.
      </p>
      <div className="rd-list">
        <div className="rd-step">
          <span>1</span>
          <div>
            <strong>3초 동안 조용히 기다리세요.</strong>
            <small>평소에 녹음할 위치에 마이크를 놓고 시작하세요.</small>
          </div>
        </div>
        <div className="rd-step">
          <span>2</span>
          <div>
            <strong>5초 동안 평소 목소리로 말하세요.</strong>
            <small>예시 문장</small>
            <q>아침 햇살이 창문을 비춥니다. 오늘은 차분하게 하루를 시작합니다.</q>
          </div>
        </div>
      </div>
      <button
        className="rd-primary"
        disabled={s.recording || !!s.busy}
        onClick={() => {
          close()
          s.calibrate()
        }}
      >
        <Mic /> 측정 시작
      </button>
    </>
  )
}
