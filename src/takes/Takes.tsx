import { useEffect, useMemo, useState } from 'react'
import {
  AudioLines,
  Check,
  ChevronDown,
  CircleCheck,
  Headphones,
  Play,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react'
import type { DialogProps } from '../dialogs/StudioDialog'
import { formatTime, lengthOf, rate, type Take } from '../projects/model'
import { closestGroup, contextClip, groupsFor, matchVolume, prepareTake } from './library'
import { Wave } from './Wave'
import './takes.css'

const seconds = (value: number) => value.toFixed(3) + '초'
const db = (value: number) => (value > 0 ? '+' : '') + value.toFixed(1) + ' dB'
const label = (t: Take) => (t.snapshot ? '원본 구간' : t.name)

export function Takes({ studio: s, close }: DialogProps) {
  const p = s.p
  const groups = useMemo(() => groupsFor(p), [p])
  const [picked, pick] = useState(s.reviewKey ?? '')
  const [removing, remove] = useState<Take | null>(null)
  useEffect(() => {
    remove(null)
  }, [p.takes])
  const [match, setMatch] = useState(false)
  const [context, setContext] = useState(false)
  const group =
    groups.find((g) => g.items.some((t) => t.key === picked)) ?? closestGroup(groups, s.selection, s.cursor)
  const candidate =
    group?.items.find((t) => t.key === picked) ??
    group?.items.findLast((t) => t.key !== group.region?.active) ??
    group?.items[0]
  const target = group?.region ?? s.selection ?? { start: s.cursor, end: s.cursor }
  const { start, end } = target
  const applied = !!candidate && candidate.key === group.region?.active
  const current = useMemo(
    () => p.track.data.subarray(Math.round(start * rate), Math.round(end * rate)),
    [start, end, p.track],
  )
  const volume = useMemo(
    () => (candidate ? matchVolume(current, candidate.data) : null),
    [current, candidate],
  )
  const gain = match && volume && !applied && !candidate?.snapshot ? volume.gain : 0
  const after = useMemo(
    () => (!candidate || applied ? current : prepareTake(p.track, { start, end }, candidate, gain)),
    [candidate, gain, current, applied, start, end, p.track],
  )
  const duration = lengthOf(after)
  const delta = duration - lengthOf(current)
  const scale = Math.max(duration, lengthOf(current), 1 / rate)
  const audition = (key: string, samples: Float32Array, withContext = context) => {
    s.audition(key, withContext ? contextClip(p.track, target, samples, 3) : samples)
  }
  const choose = (t: Take) => {
    s.stopPlayback()
    pick(t.key)
    remove(null)
    setMatch(false)
  }
  const icon = (key: string) =>
    s.preview === key ? <Square fill="currentColor" /> : <Play fill="currentColor" />
  if (!candidate)
    return (
      <div className="rd-empty">
        <AudioLines size={28} />
        <strong>아직 테이크가 없습니다</strong>
        <p>파형에서 원하는 부분을 선택하고 R을 누르면 원본과 재녹음을 비교할 수 있습니다.</p>
      </div>
    )
  const linked = !!group.region
  const position = formatTime(start) + ' – ' + formatTime(end)
  const overlap = p.track.regions?.some((r) => r.id !== group.id && r.start >= start && r.end <= end)
  const previewKey = 'after:' + candidate.key
  return (
    <>
      <div className="tk-top">
        <label className="tk-select">
          <span>{group.title}</span>
          <ChevronDown size={16} />
          <select
            aria-label="테이크 구간"
            value={group.id}
            onChange={(e) => {
              const next = groups.find((g) => g.id === e.target.value)!
              choose(next.items.findLast((t) => t.key !== next.region?.active) ?? next.items[0])
            }}
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
                {g.region ? ' · ' + formatTime(g.region.start) + ' – ' + formatTime(g.region.end) : ''} (
                {g.items.length})
              </option>
            ))}
          </select>
        </label>
        <strong>{start === end ? formatTime(start) + '에 삽입' : position}</strong>
        {linked && (
          <button
            onClick={() => {
              s.range({ start, end })
              close()
            }}
          >
            구간 선택
          </button>
        )}
      </div>
      <div className="tk-overview" aria-label="전체 트랙에서 교체할 위치">
        <Wave data={p.track.data} level={1.45} />
        <span
          style={{
            left: (start / Math.max(s.duration, 1 / rate)) * 100 + '%',
            width: ((end - start) / Math.max(s.duration, 1 / rate)) * 100 + '%',
          }}
        />
      </div>
      <div className="tk-body">
        <div className="tk-left">
          <h3>
            녹음 후보 <span>{group.items.length}</span>
          </h3>
          <div className="tk-options">
            {group.items.map((t) => (
              <div className={'tk-item' + (t.key === candidate.key ? ' picked' : '')} key={t.key}>
                <button
                  className="rd-icon"
                  aria-label={label(t) + (s.preview === t.key ? ' 정지' : ' 듣기')}
                  onClick={() => {
                    if (t.key !== candidate.key) choose(t)
                    audition(t.key, t.data, false)
                  }}
                >
                  {icon(t.key)}
                </button>
                <button className="tk-pick" aria-pressed={t === candidate} onClick={() => choose(t)}>
                  <span>
                    <b>{label(t)}</b>
                    {t.key === group.region?.active && <em>적용 중</em>}
                  </span>
                  <span>
                    <Wave data={t.data} level={1.6} />
                    <small>{seconds(lengthOf(t.data))}</small>
                  </span>
                </button>
                <button
                  className="rd-icon tk-delete"
                  aria-label={label(t) + ' 삭제'}
                  title="목록에서 삭제"
                  onClick={() => {
                    s.stopPlayback()
                    remove(t)
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
          {removing ? (
            <div className="tk-confirm" role="alert">
              <strong>{label(removing)} 삭제</strong>
              <p>
                목록에서만 삭제하고 현재 타임라인의 소리는 유지합니다.
                {removing.snapshot ? ' 이 구간의 원본 복원 후보가 사라집니다.' : ''}
              </p>
              <div>
                <button
                  onClick={(e) => {
                    e.currentTarget.closest<HTMLElement>('[role=dialog]')?.focus({ preventScroll: true })
                    remove(null)
                  }}
                >
                  취소
                </button>
                <button
                  className="rd-danger"
                  onClick={(e) => {
                    e.currentTarget.closest<HTMLElement>('[role=dialog]')?.focus({ preventScroll: true })
                    const fallback = group.items.find((t) => t.key !== removing.key)
                    if (candidate.key === removing.key) pick(fallback?.key ?? '')
                    s.deleteTake(removing)
                    setMatch(false)
                    remove(null)
                  }}
                >
                  삭제 확인
                </button>
              </div>
            </div>
          ) : (
            <p className="tk-note">
              {linked
                ? '이 구간의 후보만 표시합니다. 다른 위치는 위에서 선택하세요.'
                : s.selection
                  ? '위치 정보가 없어 직접 선택한 구간을 교체합니다.'
                  : '위치 정보가 없어 재생 커서에 삽입합니다. 교체하려면 파형을 먼저 선택하세요.'}
            </p>
          )}
        </div>
        <div className="tk-compare">
          <h3>적용 전후 비교</h3>
          <div className="tk-lane before">
            <button
              aria-label="현재 구간 듣기"
              aria-pressed={s.preview === 'before'}
              disabled={!current.length}
              onClick={() => audition('before', current)}
            >
              {icon('before')}현재
            </button>
            <div>
              <span style={{ width: (lengthOf(current) / scale) * 100 + '%' }}>
                <Wave data={current} level={1.5} />
              </span>
            </div>
            <small>{seconds(lengthOf(current))}</small>
          </div>
          <div className="tk-lane after">
            <button
              aria-label="교체 결과 듣기"
              aria-pressed={s.preview === previewKey}
              onClick={() => audition(previewKey, after)}
            >
              {icon(previewKey)}적용 후
            </button>
            <div>
              <span style={{ width: (duration / scale) * 100 + '%' }}>
                <Wave data={after} level={1.5} />
              </span>
            </div>
            <small>{seconds(duration)}</small>
          </div>
          <div className="tk-details">
            <div>
              <span>길이 변화</span>
              <b>
                {Math.abs(delta) < 1 / rate
                  ? '변화 없음'
                  : (delta > 0 ? '+' : '−') + seconds(Math.abs(delta))}
              </b>
            </div>
            <div>
              <span>뒤 구간</span>
              <b>
                {end >= s.duration
                  ? '없음'
                  : Math.abs(delta) < 1 / rate
                    ? '이동 없음'
                    : seconds(Math.abs(delta)) + (delta > 0 ? ' 뒤로' : ' 앞으로')}
              </b>
            </div>
            <div>
              <span>음량 차이</span>
              <b>{applied ? '0.0 dB' : volume ? db(volume.delta + gain) : '측정 불가'}</b>
            </div>
          </div>
          <label>
            <input
              type="checkbox"
              checked={context}
              onChange={(e) => {
                s.stopPlayback()
                setContext(e.target.checked)
              }}
            />
            <Headphones size={15} />
            앞뒤 3초 포함해 비교
          </label>
          <label title="평균 제곱근(RMS) 기준, 최대 ±12 dB">
            <input
              type="checkbox"
              disabled={applied || candidate.snapshot || !volume}
              checked={match}
              onChange={(e) => {
                s.stopPlayback()
                setMatch(e.target.checked)
              }}
            />
            음량 자동 맞춤 {gain !== 0 && <small>{db(gain)}</small>}
          </label>
          {overlap && !applied && (
            <p>교체 범위 안의 다른 구간은 위치 연결이 해제됩니다. 녹음 후보는 남습니다.</p>
          )}
        </div>
      </div>
      <div className="tk-bottom">
        <small>
          {applied ? (
            <>
              <CircleCheck size={15} />
              이미 적용된 테이크입니다.
            </>
          ) : candidate.snapshot ? (
            '저장된 원본을 그대로 복원합니다.'
          ) : (
            '적용 전까지 타임라인은 바뀌지 않습니다.'
          )}
        </small>
        <button onClick={close}>닫기</button>
        <button
          className="rd-primary"
          disabled={applied || !!removing || !after.length}
          onClick={() => {
            s.useTake(candidate, { start, end }, gain)
            close()
          }}
        >
          {candidate.snapshot ? <Undo2 /> : <Check />}
          {candidate.snapshot ? '원본 복원' : start === end ? '커서에 삽입' : '테이크 적용'}
        </button>
      </div>
    </>
  )
}
