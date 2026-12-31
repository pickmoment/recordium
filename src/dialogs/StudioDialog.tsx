import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  AudioLines,
  Download,
  FolderOpen,
  Keyboard,
  Settings2,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react'
import type { Studio } from '../app/useStudio'
import { ExportDialog } from './ExportDialog'
import { Projects } from './Library'
import { Takes } from '../takes/Takes'
import { Calibration, Settings } from './Settings'
import './dialogs.css'

const labels = {
  projects: ['프로젝트', FolderOpen],
  settings: ['스튜디오 설정', Settings2],
  export: ['내보내기', Download],
  keys: ['키보드 단축키', Keyboard],
  takes: ['테이크', AudioLines],
  calibrate: ['마이크 자동 보정', SlidersHorizontal],
} as const

export type DialogKind = keyof typeof labels
export type DialogProps = { studio: Studio; close: () => void }

const shortcuts = [
  ['재생 / 일시정지', 'Space'],
  ['녹음 / 종료', 'R'],
  ['구간 분할', 'S'],
  ['마커 추가', 'M'],
  ['선택 구간 삭제', 'Delete'],
  ['실행 취소', 'Ctrl Z'],
  ['다시 실행', 'Ctrl Shift Z'],
  ['복사', 'Ctrl C'],
  ['붙여넣기', 'Ctrl V'],
  ['전체 선택', 'Ctrl A'],
  ['반복 재생', 'L'],
  ['닫기 / 중지', 'Esc'],
]

export function StudioDialog({ studio, kind, close }: DialogProps & { kind: DialogKind }) {
  const root = useRef<HTMLDivElement>(null)
  const [title, Icon] = labels[kind]
  const props = { studio, close }
  const latest = useRef(props)
  latest.current = props
  const undoDelete = kind === 'takes' && !!studio.history.past.at(-1)?.deletion
  function undoDeletion() {
    root.current?.focus({ preventScroll: true })
    studio.command('undo')
  }
  useEffect(() => {
    const previous = document.activeElement
    root.current?.focus()
    return () => {
      if (kind === 'takes' && latest.current.studio.preview) latest.current.studio.stopPlayback()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [kind])

  return createPortal(
    <div
      className="rd-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !studio.busy) close()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (undoDelete && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ') {
          e.preventDefault()
          undoDeletion()
        }
        if (e.key === 'Escape' && !studio.busy) close()
        if (e.key !== 'Tab') return
        const focusable = root.current!.querySelectorAll<HTMLElement>(
          'button:enabled, select:enabled, input:enabled:not([type=hidden])',
        )
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (
          document.activeElement === root.current ||
          document.activeElement === (e.shiftKey ? first : last)
        ) {
          e.preventDefault()
          const next = e.shiftKey ? last : first
          next?.focus()
        }
      }}
    >
      <div
        ref={root}
        className={'rd-dialog' + (kind === 'takes' ? ' take-dialog' : '')}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rd-title"
        tabIndex={-1}
      >
        <div className="rd-head">
          <Icon size={19} />
          <h2 id="rd-title">{kind === 'takes' ? '테이크 비교' : title}</h2>
          {undoDelete && (
            <button onClick={undoDeletion}>
              <Undo2 />
              삭제 취소
            </button>
          )}
          <button
            type="button"
            aria-label={kind === 'takes' ? '비교 창 닫기' : '닫기'}
            className="rd-icon"
            onClick={close}
            disabled={!!studio.busy}
          >
            <X />
          </button>
        </div>
        <div className="rd-content">
          {kind === 'projects' && <Projects {...props} />}
          {kind === 'takes' && <Takes {...props} />}
          {kind === 'export' && <ExportDialog {...props} />}
          {kind === 'settings' && <Settings {...props} />}
          {kind === 'calibrate' && <Calibration {...props} />}
          {kind === 'keys' && (
            <div className="rd-list">
              {shortcuts.map(([action, keys]) => (
                <div key={action} className="rd-item">
                  <span className="rd-fill">{action}</span>
                  {keys.split(' ').map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
