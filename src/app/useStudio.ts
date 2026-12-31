import { copyRegion } from '../editor/segments'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioEngine, type Effects } from '../audio'
import { editAudio, type Command, type Range } from '../editor'
import {
  adjustTrack,
  decode,
  emptyTrack,
  lengthOf,
  newProject,
  rate,
  uid,
  type Take,
  type Track,
  type Project,
} from '../projects/model'
import { journalWriter, loadProject } from '../projects/storage'
import { restore } from '../projects/archive'
import { bindSource, nextNumber, placeTake, removeTake, stageTake } from '../takes/library'
import { useInput } from './useInput'
import { useProject } from '../projects/useProject'

function errorText(err: unknown) {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError')
      return '마이크 권한이 꺼져 있습니다. 브라우저 사이트 설정에서 허용하세요.'
    if (['NotFoundError', 'NotReadableError', 'OverconstrainedError'].includes(err.name))
      return '마이크를 사용할 수 없습니다. 장치 연결과 입력 설정을 확인하세요.'
  }
  return err instanceof Error ? err.message : '작업을 완료할 수 없습니다.'
}
type Change = { track: Track; deletion?: { take: Take; index: number } }
type Session = {
  autoMic: boolean
  range: Range
  line?: number
  fresh: boolean
  journal: ReturnType<typeof journalWriter>
  markers: number[]
}
export function useStudio() {
  const [engine] = useState(() => new AudioEngine())
  const [message, say] = useState('')
  const timer = useRef(0)
  const notify = useCallback((m: string) => {
    say(m)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => say(''), 4200)
  }, [])
  const store = useProject(notify)
  const { project: p, set } = store
  const { track } = p
  const duration = lengthOf(track.data)
  const [cursor, seek] = useState(0)
  const [selection, select] = useState<Range | null>(null)
  const [playing, playState] = useState(false)
  const [paused, pauseState] = useState(false)
  const [recording, recordState] = useState(false)
  const [live, stream] = useState<Float32Array>(new Float32Array())
  const [loop, repeat] = useState(false)
  const [busy, wait] = useState('')
  const [clipboard, copy] = useState<Float32Array | null>(null)
  const [preroll, setPreroll] = useState(() => {
    try {
      return localStorage.getItem('preroll') !== 'off'
    } catch {
      return true
    }
  })
  const [pauses, showPauses] = useState(false)
  useEffect(() => {
    try {
      localStorage.setItem('preroll', preroll ? 'on' : 'off')
    } catch {
      /* Storage may be disabled. */
    }
  }, [preroll])
  const [history, historyState] = useState<{ past: Change[]; future: Change[] }>({ past: [], future: [] })
  const session = useRef<Session | null>(null)
  const [reviewKey, review] = useState<string | null>(null)
  const [preview, setPreview] = useState('')
  const locked = useRef(false)
  const cancelled = useRef<(() => void) | null>(null)
  const file = useRef<HTMLInputElement>(null)

  async function task(label: string, fn: () => Promise<void>) {
    if (locked.current) return
    locked.current = true
    wait(label)
    try {
      await fn()
    } catch (err) {
      notify(errorText(err))
    } finally {
      wait('')
      locked.current = false
      cancelled.current = null
    }
  }
  const input = useInput(engine, task, notify, effects)
  useEffect(() => () => engine.dispose(), [engine])
  useEffect(() => engine.setEffects(p.effects), [p.effects, engine])
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => seek(engine.position), 32)
    return () => clearInterval(id)
  }, [playing, engine])
  useEffect(() => {
    if (!recording && store.saved !== '저장 중' && store.saved !== '저장 실패') return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [recording, store.saved])
  useEffect(() => {
    if (!recording) return
    let wake: WakeLockSentinel | undefined,
      ended = false
    navigator.wakeLock
      ?.request('screen')
      .then((w) => {
        if (ended) void w.release()
        else wake = w
      })
      .catch(() => {})
    return () => {
      ended = true
      void wake?.release()
    }
  }, [recording])

  function effects(e: Partial<Effects>) {
    set((x) => ({ ...x, effects: { ...x.effects, ...e } }))
  }
  function stopPlayback() {
    engine.stop()
    playState(false)
    setPreview('')
  }
  function go(time: number) {
    if (recording || busy) return
    stopPlayback()
    seek(Math.max(0, Math.min(time, duration)))
  }
  function range(value: Range | null) {
    if (recording || busy) return
    select(value)
    if (value) go(value.start)
  }
  function play() {
    if (recording) {
      engine.pauseRecording(!paused)
      pauseState(!paused)
      return
    }
    if (playing || preview) {
      stopPlayback()
      return
    }
    if (!duration || busy) return
    const { start, end } = selection ?? { start: 0, end: duration }
    const from = cursor < start || cursor >= end - 0.002 ? start : cursor
    playState(true)
    void engine
      .play(
        track.data,
        from,
        end,
        () => {
          playState(false)
          seek(end)
        },
        loop,
      )
      .catch((err) => {
        stopPlayback()
        notify(errorText(err))
      })
  }
  function audition(key: string, data: Float32Array) {
    stopPlayback()
    if (preview === key) return
    setPreview(key)
    void engine
      .play(data, 0, lengthOf(data), () => setPreview(''))
      .catch((e) => {
        setPreview('')
        notify(errorText(e))
      })
  }

  function remember(deletion?: Change['deletion']) {
    historyState(({ past }) => {
      const keep = [...past, { track, deletion }]
      const frames = (c: Change) => c.track.data.length + (c.deletion?.take.data.length ?? 0)
      let total = keep.reduce((sum, c) => sum + frames(c), 0)
      while (keep.length > 1 && (keep.length > 30 || total > 32e6)) total -= frames(keep.shift()!)
      return { past: keep, future: [] }
    })
  }
  function change(next: Track, at: number, take?: Take) {
    stopPlayback()
    remember()
    set((x) => ({
      ...x,
      track: next,
      sample: take ? false : x.sample,
      takes: take ? [...x.takes, take] : x.takes,
    }))
    seek(at)
    select(null)
  }
  function deleteTake(take: Take) {
    const index = p.takes.findIndex((t) => t.key === take.key)
    if (index < 0) return
    stopPlayback()
    remember({ take, index })
    set((x) => ({ ...x, ...removeTake(x.track, x.takes, take) }))
    notify('테이크를 삭제했습니다. Ctrl+Z로 되돌릴 수 있습니다.')
  }
  function paste(data: Float32Array, span: Range) {
    const out = editAudio(track.data, rate, span, 'replace', data)
    change(adjustTrack(track, out, span, 'splice'), span.start)
    select({ start: span.start, end: span.start + lengthOf(data) })
  }
  function useTake(t: Take, span: Range, gain: number) {
    const next = placeTake(track, t, span, gain)
    change(next, span.start)
    set((x) => ({ ...x, sample: false }))
    select({ start: span.start, end: span.start + lengthOf(t.data) })
  }
  function open(next: Project) {
    stopPlayback()
    historyState({ past: [], future: [] })
    // When changing projects keep just the copied audio, not its parent recording.
    if (next.id !== p.id) copy((data) => data?.slice() ?? null)
    set(next)
    select(null)
    seek(0)
    repeat(false)
  }
  function openId(id: string) {
    return task('프로젝트 여는 중', async () => {
      await store.queue.current
      const next = await loadProject(id)
      if (next) open(next)
    })
  }
  function importFile(blob: File) {
    if (recording || busy) return
    stopPlayback()
    void task('파일 불러오는 중', async () => {
      if (blob.name.endsWith('.recordium')) {
        open(await restore(blob))
        return
      }
      const data = await decode(blob).catch(() => {
        throw new Error('이 브라우저에서 읽을 수 있는 오디오 파일을 선택하세요.')
      })
      const next = newProject(blob.name.replace(/\.[^.]*$/, ''))
      next.track = emptyTrack(data)
      next.takes = [{ name: '가져온 원본', data, key: next.track.key }]
      next.track = bindSource(next.track, next.takes[0])
      open(next)
    })
  }
  function record(line?: number) {
    if (recording) {
      void finish()
      return
    }
    if (busy) return
    stopPlayback()
    const fresh = p.sample && !selection && line === undefined
    const cue = line !== undefined ? track.cues.find((c) => c.line === line) : selection
    const later = line === undefined ? undefined : track.cues.find((c) => c.line > line)
    const at = fresh ? 0 : (later?.start ?? duration)
    const span = cue ?? { start: at, end: at }
    return task('마이크 연결 중', async () => {
      await input.connect()
      void navigator.storage?.persist?.().catch(() => {})
      if (cue && span.start > 0.05 && preroll) {
        wait('앞 구간 재생 중 · 곧 녹음이 시작됩니다')
        const proceed = await new Promise<boolean>((resolve, reject) => {
          cancelled.current = () => {
            engine.stop()
            resolve(false)
          }
          engine.play(track.data, Math.max(0, span.start - 2), span.start, () => resolve(true)).catch(reject)
        })
        if (!proceed) {
          if (!input.connected) input.disconnect()
          return
        }
        cancelled.current = null
      }
      const journal = journalWriter(() =>
        notify('임시 저장 공간이 부족합니다. 녹음을 마치고 파일로 내보내세요.'),
      )
      await engine.startRecording((chunk) => {
        journal.append(chunk)
        const audio = engine.recorded
        stream(audio)
        seek(audio.length / rate)
      })
      session.current = { autoMic: !input.connected, fresh, range: span, line, journal, markers: [] }
      seek(0)
      stream(new Float32Array())
      pauseState(false)
      recordState(true)
    })
  }
  async function finish() {
    const s = session.current
    if (!s) return
    await task('녹음 정리 중', async () => {
      const data = await engine.stopRecording()
      if (s.autoMic && !input.monitoring) input.disconnect()
      await s.journal.drain()
      session.current = null
      recordState(false)
      pauseState(false)
      stream(new Float32Array())
      if (!data.some((sample) => sample !== 0)) {
        seek(s.range.start)
        notify('입력이 없어 기존 녹음을 유지했습니다. 시스템의 마이크 음소거를 확인하세요.')
        await s.journal.clear()
        return
      }
      store.session.current = s.journal.id
      const t = {
        data,
        key: uid(),
        markers: s.markers,
        line: s.line,
        name:
          (s.line != null ? s.line + 1 + '번 문장 · ' : '') + '테이크 ' + (s.fresh ? 1 : nextNumber(p.takes)),
      }
      if (s.range.end > s.range.start) {
        set((x) => stageTake(x, s.range, t))
        select({ start: s.range.start, end: s.range.end })
        seek(s.range.start)
        review(t.key)
        return
      }
      if (s.fresh || (!duration && s.line === undefined)) {
        const next = { ...(s.fresh ? newProject() : p), text: p.text, effects: p.effects }
        next.track = bindSource({ ...emptyTrack(data), key: t.key, markers: s.markers }, t)
        next.takes = s.fresh ? [t] : [...p.takes, t]
        if (s.fresh) open(next)
        else change(next.track, 0, t)
      } else {
        const next = placeTake(track, t, s.range, 0, s.line)
        change(next, s.range.start, t)
        if (s.line !== undefined) select({ start: s.range.start, end: s.range.start + lengthOf(data) })
      }
      notify('녹음을 마쳤습니다. 테이크에서 원본을 다시 들을 수 있습니다.')
    })
  }
  useEffect(() => {
    engine.onDeviceLost = () => {
      input.disconnect()
      if (session.current) void finish()
      notify('마이크 연결이 끊어졌습니다.')
    }
  })
  function markers(list: number[]) {
    if (session.current) {
      session.current.markers = list
      return
    }
    change({ ...track, markers: list }, cursor)
  }
  function command(cmd: Command) {
    if (busy || recording) return
    if (cmd === 'pauses') {
      stopPlayback()
      showPauses(true)
      return
    }
    if (cmd === 'import') {
      file.current?.click()
      return
    }
    if (cmd === 'loop') {
      stopPlayback()
      repeat(!loop)
      return
    }
    if (cmd === 'rerecord') {
      void record()
      return
    }
    if (cmd === 'undo' || cmd === 'redo') {
      const { past, future } = history
      const undo = cmd === 'undo'
      const next = (undo ? past : future).at(-1)
      if (!next) return
      stopPlayback()
      const reverse = { track, deletion: next.deletion }
      historyState(
        undo
          ? { past: past.slice(0, -1), future: [...future, reverse] }
          : { past: [...past, reverse], future: future.slice(0, -1) },
      )
      set((x) => {
        const takes = x.takes.slice()
        if (next.deletion) {
          const { take, index } = next.deletion
          if (undo) takes.splice(index, 0, take)
          else {
            const i = takes.findIndex((t) => t.key === take.key)
            if (i >= 0) takes.splice(i, 1)
          }
        }
        return { ...x, track: next.track, takes }
      })
      select(null)
      seek(Math.min(cursor, lengthOf(next.track.data)))
      return
    }
    if (cmd === 'split') {
      if (cursor > 0 && cursor < duration && !track.markers.some((m) => Math.abs(m - cursor) < 0.001)) {
        markers([...track.markers, cursor].sort((a, b) => a - b))
        notify('분할한 구간을 더블클릭해 선택하세요.')
      }
      return
    }
    if (cmd === 'paste') {
      if (clipboard) paste(clipboard, selection ?? { start: cursor, end: cursor })
      return
    }
    if (!selection) return
    if (cmd === 'copy') {
      copy(copyRegion(track.data, Math.round(selection.start * rate), Math.round(selection.end * rate)))
      notify('선택 구간을 복사했습니다.')
      return
    }
    const data = editAudio(track.data, rate, selection, cmd)
    change(
      adjustTrack(track, data, selection, cmd === 'trim' ? 'trim' : cmd === 'cut' ? 'splice' : 'same'),
      cmd === 'trim' ? 0 : selection.start,
    )
  }
  function stop() {
    if (cancelled.current) {
      cancelled.current()
      return
    }
    if (recording) void finish()
    else {
      stopPlayback()
      seek(selection?.start ?? 0)
    }
  }
  return {
    p,
    set,
    ready: store.ready,
    locked: store.locked,
    saved: store.saved,
    sources: store.sources,
    engine,
    ...input,
    calibrate: () => {
      stopPlayback()
      input.calibrate()
    },
    busy: input.guidance || busy,
    recording,
    paused,
    playing,
    play,
    record,
    stop,
    stopPlayback,
    go,
    range,
    selection,
    cursor,
    duration,
    live,
    loop,
    preview,
    audition,
    useTake,
    reviewKey,
    review,
    deleteTake,
    notify,
    message,
    effects,
    task,
    preroll,
    setPreroll,
    open,
    openId,
    file,
    importFile,
    command,
    markers,
    history,
    clipboard,
    session: session.current,
    pauses,
    closePauses: () => {
      stopPlayback()
      showPauses(false)
    },
    applyPauses: (t: Track) => {
      showPauses(false)
      change(t, 0)
    },
    previewPause: ({ start, end }: Range) => {
      stopPlayback()
      void engine.play(track.data, start, end, () => {}).catch((err) => notify(errorText(err)))
    },
  }
}
export type Studio = ReturnType<typeof useStudio>
