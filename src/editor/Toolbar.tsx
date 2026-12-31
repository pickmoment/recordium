import { Fragment, useEffect, useRef, useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  BetweenVerticalStart,
  ClipboardPaste,
  Copy,
  Crop,
  Ellipsis,
  Flag,
  FoldHorizontal,
  FolderOpen,
  Maximize,
  Mic,
  Redo2,
  Repeat2,
  Scissors,
  Undo2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react'
import type { Command } from './edits'
import type { TimelineProps } from './Timeline'

type Tool = {
  id: Command | 'marker'
  label: string
  icon: LucideIcon
  minWidth: number
  group?: boolean
  disabled?: boolean
  active?: boolean
}

type ToolbarProps = Pick<
  TimelineProps,
  'canUndo' | 'canRedo' | 'canPaste' | 'loop' | 'selection' | 'recording' | 'onCommand'
> & {
  width: number
  hasAudio: boolean
  canSplit: boolean
  onMarker: () => void
  markerHere: boolean
  zoom: number
  maxZoom: number
  onZoom: (value: number) => void
}

export function Toolbar({
  canUndo,
  canRedo,
  canPaste = true,
  canSplit,
  hasAudio,
  selection,
  recording,
  loop,
  width,
  onCommand,
  onMarker,
  markerHere,
  zoom,
  maxZoom,
  onZoom,
}: ToolbarProps) {
  const [menu, setMenu] = useState<{ top: number; left: number; maxHeight: number } | null>(null)
  const more = useRef<HTMLDivElement>(null)
  const showMenu = () => {
    const rect = more.current?.getBoundingClientRect()
    if (!rect || menu) return setMenu(null)
    const left = Math.max(8, Math.min(window.innerWidth - 200, rect.left - 5))
    const below = window.innerHeight - rect.bottom - 14
    const above = rect.top - 14
    const maxHeight = Math.min(Math.max(below, above), 440)
    const top = below > above ? rect.bottom + 6 : rect.top - 6
    setMenu({ top, left, maxHeight: below > above ? maxHeight : -maxHeight })
  }
  useEffect(() => {
    if (!menu) return
    const closeOutside = (event: Event) => {
      if (!more.current?.contains(event.target as Node)) setMenu(null)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', escape)
    document.addEventListener('scroll', closeOutside, true)
    window.addEventListener('resize', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', escape)
      document.removeEventListener('scroll', closeOutside, true)
      window.removeEventListener('resize', closeOutside)
    }
  }, [menu])
  const tools: Tool[] = [
    { id: 'undo', label: '실행 취소', icon: Undo2, minWidth: 345, disabled: !canUndo },
    { id: 'redo', label: '다시 실행', icon: Redo2, minWidth: 345, disabled: !canRedo },
    {
      id: 'split',
      label: '재생 위치에서 분할',
      icon: BetweenVerticalStart,
      minWidth: 507,
      group: true,
      disabled: !canSplit,
    },
    { id: 'cut', label: '선택 구간 삭제', icon: Scissors, minWidth: 410, disabled: !selection },
    { id: 'trim', label: '선택 구간만 남기기', icon: Crop, minWidth: 552, disabled: !selection },
    { id: 'silence', label: '선택 구간 무음 처리', icon: VolumeX, minWidth: 585, disabled: !selection },
    { id: 'rerecord', label: '선택 구간 재녹음', icon: Mic, minWidth: 450, disabled: !selection },
    {
      id: 'marker',
      label: markerHere ? '현재 마커 삭제' : '마커 추가',
      icon: Flag,
      minWidth: 638,
      group: true,
      disabled: !hasAudio,
      active: markerHere,
    },
    { id: 'loop', label: '반복 재생', icon: Repeat2, minWidth: 680, disabled: !hasAudio, active: loop },
    { id: 'pauses', label: '긴 무음 줄이기', icon: FoldHorizontal, minWidth: 760, disabled: !hasAudio },
    { id: 'copy', label: '선택 구간 복사', icon: Copy, minWidth: Infinity, disabled: !selection },
    { id: 'paste', label: '붙여넣기', icon: ClipboardPaste, minWidth: Infinity, disabled: !canPaste },
    { id: 'fadeIn', label: '페이드 인', icon: ArrowUpRight, minWidth: Infinity, disabled: !selection },
    { id: 'fadeOut', label: '페이드 아웃', icon: ArrowDownRight, minWidth: Infinity, disabled: !selection },
    { id: 'import', label: '오디오 가져오기', icon: FolderOpen, minWidth: Infinity },
  ]
  function toolButton({ id, label, icon: Icon, group, disabled, active }: Tool, expanded = false) {
    return (
      <Fragment key={id}>
        {group && !expanded && <span className="tl-sep" />}
        <button
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={active}
          disabled={disabled || (recording && id !== 'marker')}
          onClick={() => {
            setMenu(null)
            if (id === 'marker') onMarker()
            else onCommand(id)
          }}
        >
          <Icon size={17} strokeWidth={1.8} />
          {expanded && label}
        </button>
      </Fragment>
    )
  }

  return (
    <header className="tl-toolbar">
      <h2>타임라인</h2>
      {width >= 345 && <span className="tl-sep" />}
      {tools.filter((t) => width >= t.minWidth).map((t) => toolButton(t))}
      <div ref={more}>
        <button
          type="button"
          aria-label="편집 도구 더보기"
          title="편집 도구 더보기"
          aria-expanded={!!menu}
          onClick={showMenu}
        >
          <Ellipsis size={18} />
        </button>
        {menu && (
          <div
            className="tl-menu"
            style={{
              ...menu,
              maxHeight: Math.abs(menu.maxHeight),
              transform: menu.maxHeight < 0 ? 'translateY(-100%)' : undefined,
            }}
          >
            {tools.filter((t) => width < t.minWidth || t.id === 'pauses').map((t) => toolButton(t, true))}
          </div>
        )}
      </div>
      <div className="tl-zoom">
        <button
          type="button"
          aria-label="축소"
          title="축소"
          disabled={zoom <= 1}
          onClick={() => onZoom(zoom / 2)}
        >
          <ZoomOut size={17} strokeWidth={1.8} />
        </button>
        {width >= 490 && (
          <input
            type="range"
            aria-label="타임라인 배율"
            aria-valuetext={zoom.toFixed(1) + '배'}
            min={0}
            max={Math.log2(maxZoom)}
            step="any"
            value={Math.log2(zoom)}
            disabled={maxZoom <= 1}
            onChange={(event) => onZoom(2 ** Number(event.target.value))}
            style={{ backgroundSize: (Math.log2(zoom) / (Math.log2(maxZoom) || 1)) * 100 + '% 100%' }}
          />
        )}
        <button
          type="button"
          aria-label="확대"
          title="확대"
          disabled={zoom >= maxZoom}
          onClick={() => onZoom(zoom * 2)}
        >
          <ZoomIn size={17} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          aria-label="전체 구간 보기"
          title="전체 구간 보기"
          disabled={!hasAudio}
          onClick={() => onZoom(1)}
        >
          <Maximize size={16} strokeWidth={1.8} />
        </button>
      </div>
    </header>
  )
}
