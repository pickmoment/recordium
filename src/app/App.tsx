import { lazy, Suspense, useState } from 'react'
import {
  AudioLines,
  Check,
  CheckCheck,
  Download,
  FolderOpen,
  Keyboard,
  LoaderCircle,
  Pencil,
  Plus,
  ScrollText,
  Settings2,
  Upload,
} from 'lucide-react'
import { Timeline, PauseEditor } from '../editor'
import { useSignal, Spectrum } from '../analysis/Spectrum'
import { Inspector } from './Inspector'
import { Transport } from './Transport'
import { useStudio } from './useStudio'
import { useKeys } from './keys'
import { newProject, rate } from '../projects/model'
import { groupsFor } from '../takes/library'
import type { DialogKind } from '../dialogs'
import '../styles/studio.css'

const Prompter = lazy(() => import('../prompter').then((m) => ({ default: m.Prompter })))
const Dialog = lazy(() => import('../dialogs').then((m) => ({ default: m.StudioDialog })))
export function App() {
  const s = useStudio()
  const { p } = s
  const [modal, dialog] = useState<DialogKind | null>(null)
  const kind = s.reviewKey ? 'takes' : modal
  const [prompt, mode] = useState(false)
  const [renaming, rename] = useState(false)
  const { level, bins, active, warning } = useSignal(s)
  useKeys(s, !!kind || !s.ready || s.pauses)
  if (s.locked)
    return (
      <div className="launch">
        다른 탭에서 Recordium을 사용 중입니다. 그 탭을 닫은 후 다시 열어 주세요.
        <button className="primary" onClick={() => location.reload()}>
          다시 열기
        </button>
      </div>
    )
  if (!s.ready) return <div className="launch">Recordium</div>
  const source =
    s.playing || s.preview
      ? '재생 중'
      : s.recording
        ? s.paused
          ? '일시정지'
          : '녹음 중'
        : s.connected
          ? '실시간 입력'
          : s.duration
            ? '트랙 분석'
            : '입력 대기'
  const preventChange = s.recording || !!s.busy
  return (
    <div
      className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (e.dataTransfer.files.length && !kind && !s.pauses) s.importFile(e.dataTransfer.files[0])
      }}
    >
      <header className="top">
        <div className="brand">
          <svg viewBox="0 0 36 36" width="35" height="35" aria-hidden="true">
            <path
              d="M3 15v6m7.5-12v18M18 3v30M25.5 10v16M33 15v6"
              stroke="currentColor"
              strokeWidth="4.4"
              strokeLinecap="round"
            />
          </svg>
          Recordium
        </div>
        <nav>
          <button className={!prompt ? 'current' : ''} onClick={() => mode(false)}>
            <AudioLines />
            스튜디오
          </button>
          <button className={prompt ? 'current' : ''} onClick={() => mode(true)}>
            <ScrollText />
            프롬프터
          </button>
          <button disabled={preventChange} onClick={() => dialog('projects')}>
            <FolderOpen />
            프로젝트
          </button>
        </nav>
        <div className="actions">
          <button className="icon keys" title="키보드 단축키" onClick={() => dialog('keys')}>
            <Keyboard size={20} />
          </button>
          <button
            className="icon"
            title="설정"
            aria-label="설정"
            disabled={preventChange}
            onClick={() => dialog('settings')}
          >
            <Settings2 size={20} />
          </button>
          <button className="primary" disabled={preventChange} onClick={() => dialog('export')}>
            <Download size={17} strokeWidth={2.3} />
            내보내기
          </button>
        </div>
      </header>
      <main>
        <div className="project-line">
          <div className="project-title">
            {renaming ? (
              <input
                autoFocus
                aria-label="프로젝트 이름"
                maxLength={64}
                defaultValue={p.name}
                onBlur={(e) => {
                  const name = e.target.value.trim()
                  if (name) s.set((x) => ({ ...x, name }))
                  rename(false)
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') {
                    e.currentTarget.value = p.name
                    e.currentTarget.blur()
                  }
                }}
              />
            ) : (
              <button title="이름 변경" onClick={() => rename(true)}>
                <h1>{p.name}</h1>
                <Pencil size={15} />
              </button>
            )}
            {p.sample && <span className="badge">예제</span>}
            <span className="saved">
              {s.saved === '저장됨' ? <CheckCheck size={15} /> : <Check size={14} />}
              {s.saved}
            </span>
          </div>
          <div className="project-actions">
            <button disabled={preventChange} onClick={() => s.command('import')}>
              <Upload size={15} />
              가져오기
            </button>
            <button disabled={preventChange} onClick={() => s.open(newProject())}>
              <Plus size={17} />새 녹음
            </button>
          </div>
        </div>
        <div className="workspace">
          <div className={'surface' + (prompt ? ' reading' : '')}>
            {prompt ? (
              <Suspense fallback={<div className="panel" />}>
                <Prompter
                  key={p.id}
                  text={p.text}
                  onText={(text) => s.set((x) => ({ ...x, text }))}
                  recording={s.recording}
                  playing={s.playing}
                  paused={s.paused}
                  recordingLine={s.session?.line}
                  cursor={s.cursor}
                  duration={s.duration}
                  analyser={s.engine.raw}
                  cues={p.track.cues}
                  onCues={(cues) => s.set((x) => ({ ...x, track: { ...x.track, cues } }))}
                  onSeek={(v) => {
                    s.range(null)
                    s.go(v)
                  }}
                  onRecord={s.record}
                  onStop={s.stop}
                />
              </Suspense>
            ) : (
              <Spectrum bins={bins} source={source} s={s} active={active} />
            )}
            <Timeline
              groups={s.recording ? [] : groupsFor(p)}
              onGroup={(region) => {
                s.range({ start: region.start, end: region.end })
                dialog('takes')
              }}
              key={p.id}
              trackName={s.recording ? '녹음 중' : p.name}
              data={s.recording ? s.live : p.track.data}
              rate={rate}
              cursor={s.cursor}
              selection={s.recording ? null : s.selection}
              onSeek={s.go}
              onSelect={s.range}
              recording={s.recording}
              playing={s.playing}
              markers={s.session?.markers ?? p.track.markers}
              onMarkers={s.markers}
              onCommand={s.command}
              canUndo={!!s.history.past.length}
              canRedo={!!s.history.future.length}
              canPaste={!!s.clipboard}
              loop={s.loop}
            />
            <Transport
              s={s}
              takes={() => {
                s.stopPlayback()
                dialog('takes')
              }}
            />
          </div>
          <Inspector s={s} level={level} warning={warning} calibrate={() => dialog('calibrate')} />
        </div>
        <footer>
          <span>
            <i />
            48 kHz <em /> 모노 <em /> 32-bit float
          </span>
          <span>
            {s.recording
              ? '녹음 중에는 이 탭을 열어 두세요'
              : s.selection
                ? 'R 키로 선택 구간을 다시 녹음할 수 있습니다'
                : p.sample
                  ? '녹음을 시작하면 새 프로젝트에 저장됩니다'
                  : '이 기기에 자동 저장됩니다'}
          </span>
        </footer>
      </main>
      <input
        ref={s.file}
        hidden
        type="file"
        accept="audio/*,.wav,.flac,.mp3,.m4a,.aac,.opus,.webm,.ogg,.recordium"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) s.importFile(file)
          e.target.value = ''
        }}
      />
      {s.pauses && (
        <PauseEditor
          track={p.track}
          onApply={s.applyPauses}
          onClose={s.closePauses}
          onPreview={s.previewPause}
        />
      )}
      {kind && (
        <Suspense fallback={null}>
          <Dialog
            studio={s}
            kind={kind}
            close={() => {
              s.review(null)
              dialog(null)
            }}
          />
        </Suspense>
      )}
      {s.busy && (
        <div className="busy">
          <div>
            <LoaderCircle className="spin" size={20} />
            {s.busy}
            {s.busy.includes('앞 구간') && <button onClick={s.stop}>취소</button>}
          </div>
        </div>
      )}
      {s.message && (
        <div className="toast" role="status">
          {s.message}
        </div>
      )}
    </div>
  )
}
