import { useEffect } from 'react'
import type { Studio } from './useStudio'
export function useKeys(s: Studio, blocked: boolean) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (blocked || e.defaultPrevented || e.isComposing || e.repeat) return
      if ((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]')) return
      if (e.code === 'Space' && (e.target as HTMLElement)?.closest('button:focus-visible')) return
      if (e.code === 'Escape') {
        s.stop()
        s.range(null)
        return
      }
      if (s.busy) return
      if (e.ctrlKey || e.metaKey) {
        if (s.recording) return
        switch (e.code) {
          case 'KeyZ':
            s.command(e.shiftKey ? 'redo' : 'undo')
            break
          case 'KeyY':
            s.command('redo')
            break
          case 'KeyA':
            if (s.duration) s.range({ start: 0, end: s.duration })
            break
          case 'KeyC':
            s.command('copy')
            break
          case 'KeyV':
            s.command('paste')
            break
          default:
            return
        }
      } else {
        switch (e.code) {
          case 'KeyR':
            s.record()
            break
          case 'Space':
            s.play()
            break
          case 'KeyM':
            s.markers([...(s.session?.markers ?? s.p.track.markers), s.cursor].sort((a, b) => a - b))
            break
          case 'KeyS':
            s.command('split')
            break
          case 'KeyL':
            s.command('loop')
            break
          case 'Delete':
            s.command('cut')
            break
          default:
            return
        }
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })
}
