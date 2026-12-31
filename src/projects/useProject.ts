import { useEffect, useRef, useState } from 'react'
import type { Source } from './manifest'
import { example, newProject, type Project } from './model'
import { loadProject, recoverSessions, saveProject } from './storage'

type Notify = (message: string) => void

export function useProject(notify: Notify) {
  const [project, set] = useState<Project>(() => newProject())
  const [ready, setReady] = useState(false)
  // Expose "saved" only for the exact revision whose storage transaction finished.
  // A take can be restored and the page reloaded before passive effects run.
  const [result, status] = useState<{ revision: Project; failed: boolean; sources?: Source[] } | null>(null)
  const saved = !ready
    ? '불러오는 중'
    : result?.revision !== project
      ? '저장 중'
      : result.failed
        ? '저장 실패'
        : '저장됨'
  const [locked, setLocked] = useState(false)
  const queue = useRef(Promise.resolve())
  const session = useRef<string | undefined>(undefined)
  const previous = useRef<Project | null>(null)
  const unlock = useRef<() => void>(() => {})
  useEffect(() => {
    let alive = true
    async function init() {
      try {
        const count = await recoverSessions()
        const p = await loadProject()
        if (count) notify('중단된 녹음 ' + count + '개를 별도 프로젝트로 복구했습니다.')
        if (alive) set(p ?? (await example().catch(() => newProject())))
      } catch (error) {
        console.error(error)
        notify('저장소를 열 수 없습니다. 작업을 마치면 파일로 백업하세요.')
      } finally {
        if (alive) setReady(true)
      }
    }
    if (navigator.locks) {
      void navigator.locks.request('recordium-editor', { ifAvailable: true }, async (lock) => {
        if (!lock) {
          setLocked(true)
          return
        }
        const closed = new Promise<void>((resolve) => {
          unlock.current = resolve
        })
        await init()
        if (alive) await closed
      })
    } else void init()
    const close = () => unlock.current()
    const reopen = (ev: PageTransitionEvent) => {
      if (ev.persisted) location.reload()
    }
    window.addEventListener('pagehide', close)
    window.addEventListener('pageshow', reopen)
    return () => {
      alive = false
      window.removeEventListener('pagehide', close)
      window.removeEventListener('pageshow', reopen)
      close()
    }
  }, [notify])

  useEffect(() => {
    if (!ready || previous.current === project) return
    previous.current = project
    const completed = session.current
    session.current = undefined
    queue.current = queue.current
      .then(async () => {
        const sources = await saveProject(project, completed)
        if (previous.current === project) status({ revision: project, failed: false, sources })
      })
      .catch((e) => {
        console.error(e)
        if (previous.current === project) status({ revision: project, failed: true })
        notify('자동 저장에 실패했습니다. 저장 공간을 확인하고 프로젝트를 백업하세요.')
      })
  }, [project, ready, notify])
  return {
    project,
    set,
    ready,
    saved,
    locked,
    session,
    queue,
    sources: result?.revision === project ? result.sources : undefined,
  }
}
