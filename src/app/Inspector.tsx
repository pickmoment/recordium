import { useState, type CSSProperties } from 'react'
import {
  ChevronDown,
  Mic,
  Headphones,
  AudioLines,
  SlidersHorizontal,
  RotateCcw,
  ScanLine,
  ChevronRight,
  X,
  Podcast,
  Power,
} from 'lucide-react'
import { defaultEffects, presets, type Effects } from '../audio'
import { Meter } from '../analysis/Spectrum'
import type { Studio } from './useStudio'

type Key = Exclude<keyof Effects, 'bypass' | 'hum'>
const main: [Key, string, number, number, string][] = [
  ['highpass', '저주파 차단', 0, 200, ' Hz'],
  ['noise', '배경 소음 감소', 0, 100, '%'],
  ['deess', '치찰음 완화', 0, 100, '%'],
  ['compression', '음량 균일화', 0, 100, '%'],
  ['gain', '출력 게인', -12, 12, ' dB'],
]
const advanced: [Key, string, number, number, string][] = [
  ['highpass', '저주파 차단', 0, 250, ' Hz'],
  ['bass', '저음 · 120 Hz', -12, 12, ' dB'],
  ['mid', '중저음 · 320 Hz', -12, 12, ' dB'],
  ['presence', '명료도 · 3 kHz', -12, 12, ' dB'],
  ['lowpass', '고주파 차단', 0, 22000, ' Hz'],
]
function Control({ item, s }: { item: (typeof main)[number]; s: Studio }) {
  const [key, label, min, max, unit] = item
  const v = s.p.effects[key]
  return (
    <div className="effect-control">
      <label>
        <span>{label}</span>
        <b>{!v && unit === ' Hz' ? '끔' : (v > 0 && unit === ' dB' ? '+' : '') + v + unit}</b>
      </label>
      <input
        type="range"
        min={min}
        max={max}
        step={unit === ' dB' ? 0.5 : key === 'lowpass' ? 100 : 1}
        value={v}
        aria-label={label}
        style={{ '--fill': ((v - min) / (max - min)) * 100 + '%' } as CSSProperties}
        onChange={(e) => s.effects({ [key]: Number(e.target.value), bypass: false })}
        onDoubleClick={() => s.effects({ [key]: defaultEffects[key] })}
      />
    </div>
  )
}
export function Inspector({
  s,
  level,
  calibrate,
  warning,
}: {
  s: Studio
  level: number
  calibrate: () => void
  warning: string
}) {
  const [advancedOpen, detail] = useState(false)
  const [presetName, name] = useState('내레이션')
  const fx = s.p.effects
  const micName =
    s.engine.inputTrack?.label || s.devices.find((d) => d.deviceId === s.device)?.label || '기본 마이크'
  const matching = Object.keys(presets).find((k) =>
    Object.entries(presets[k]).every(([key, v]) => key === 'bypass' || fx[key as Key] === v),
  )
  return (
    <aside>
      <section className="panel devices">
        <div className="inspector-title">
          <h2>마이크</h2>
          <button className="calibration" onClick={calibrate} disabled={s.recording}>
            <ScanLine size={14} />
            자동 설정
          </button>
        </div>
        <div className="device-tools">
          <div className="field">
            <Mic size={17} className={s.connected ? 'mint' : ''} />
            <span>{micName}</span>
            <ChevronDown size={15} />
            <select
              aria-label="마이크 선택"
              title={micName}
              value={s.device}
              disabled={s.recording}
              onChange={(e) => s.mic(e.target.value)}
            >
              <option value="">기본 마이크</option>
              {s.devices.map((d, i) => (
                <option value={d.deviceId} key={d.deviceId}>
                  {d.label || '마이크 ' + (i + 1)}
                </option>
              ))}
            </select>
          </div>
          <button
            className="device-btn"
            disabled={s.recording}
            aria-pressed={s.connected}
            title={s.connected ? '마이크 연결 해제' : '마이크 연결 및 입력 확인'}
            onClick={() => s.mic()}
          >
            <Power size={17} />
          </button>
          <button
            className="device-btn"
            aria-pressed={s.monitoring}
            title="헤드폰 모니터링"
            onClick={() => {
              if (
                s.monitoring ||
                window.confirm('스피커로 들으면 큰 울림이 발생할 수 있습니다. 헤드폰을 착용하셨나요?')
              )
                s.monitor()
            }}
          >
            <Headphones size={18} />
          </button>
        </div>
        <Meter level={level} source={s.playing || s.preview ? '재생' : s.connected ? '입력' : '트랙'} />
        {warning && (
          <p role="status" className="input-warning">
            {warning}
          </p>
        )}
      </section>
      <section className={'panel effects' + (fx.bypass ? ' bypassed' : '')}>
        <div className="inspector-title">
          <h2>{advancedOpen ? '이퀄라이저' : '음성 보정'}</h2>
          {advancedOpen ? (
            <button className="icon" onClick={() => detail(false)} title="이퀄라이저 닫기">
              <X size={17} />
            </button>
          ) : (
            <>
              <button
                className="icon"
                title="프리셋 초기화"
                onClick={() => s.effects({ ...presets[presetName], bypass: false })}
              >
                <RotateCcw size={15} />
              </button>
              <button
                className="switch"
                aria-label="음성 보정"
                role="switch"
                aria-checked={!fx.bypass}
                onClick={() => s.effects({ bypass: !fx.bypass })}
              >
                <span />
              </button>
            </>
          )}
        </div>
        {advancedOpen ? (
          <div className="field preset">
            <AudioLines size={17} />
            <span>전원 잡음 제거 · {fx.hum ? fx.hum + ' Hz' : '끔'}</span>
            <ChevronDown size={16} />
            <select
              aria-label="전원 잡음 제거"
              value={fx.hum ?? 0}
              onChange={(e) => s.effects({ hum: Number(e.target.value) as 0 | 50 | 60, bypass: false })}
            >
              <option value="0">끔</option>
              <option value="60">60 Hz</option>
              <option value="50">50 Hz</option>
            </select>
          </div>
        ) : (
          <div className="field preset">
            <Podcast size={17} />
            <span>{matching ?? '사용자 설정'}</span>
            <ChevronDown size={16} />
            <select
              aria-label="음성 프리셋"
              value={matching ?? ''}
              onChange={(e) => {
                name(e.target.value)
                s.effects(presets[e.target.value])
              }}
            >
              <option value="" disabled>
                사용자 설정
              </option>
              {Object.keys(presets).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
        )}
        <div className="control-set">
          {(advancedOpen ? advanced : main).map((item) => (
            <Control item={item} key={item[0]} s={s} />
          ))}
        </div>
        <button className="eq-toggle" onClick={() => detail(!advancedOpen)}>
          {advancedOpen ? <AudioLines size={16} /> : <SlidersHorizontal size={16} />}
          {advancedOpen ? '음성 보정으로 돌아가기' : '이퀄라이저 설정'}
          <ChevronRight size={15} />
        </button>
      </section>
    </aside>
  )
}
