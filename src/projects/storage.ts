import { openDB } from 'idb'
import { getPeaks, restorePeaks } from '../editor/waveform'
import { type Project, newProject, emptyTrack, uid } from './model'
import { describe, hydrate, keys, type Source, type Metadata } from './manifest'
import { pack, unpack } from './codec'

const db = openDB('recordium', 1, {
  upgrade(db) {
    for (const name of ['projects', 'audio', 'journal', 'settings']) db.createObjectStore(name)
  },
})
const disk = navigator.storage
  ?.getDirectory?.()
  .then((root) => root.getDirectoryHandle('pcm', { create: true }))
  .catch(() => undefined)

async function storeAudio(data: Float32Array, created: string[]): Promise<Source> {
  const { blob, encoding } = await pack(data)
  const key = uid()
  created.push(key)
  const dir = await disk
  if (dir) {
    const file = await dir.getFileHandle(key, { create: true })
    const writer = await file.createWritable()
    try {
      await writer.write(blob)
      await writer.close()
    } catch (e) {
      await writer.abort().catch(() => {})
      throw e
    }
  } else await (await db).put('audio', blob, key)
  return { key, encoding, bytes: blob.size, frames: data.length }
}

async function getAudio(key: string, ref?: Source): Promise<Float32Array> {
  const dir = await disk
  let out: Blob | Float32Array | undefined
  try {
    const file = await dir?.getFileHandle(key)
    if (file) out = await file.getFile()
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e
  }
  out ??= await (await db).get('audio', key)
  if (!out) throw new Error('기기에 저장된 오디오 파일을 찾지 못했습니다.')
  if (out instanceof Float32Array) return out
  if (!ref) return new Float32Array(await out.arrayBuffer())
  return unpack(out, ref.encoding, ref.frames)
}

const peaksKey = (id: string) => 'peaks/' + id

export async function saveProject(p: Project, completedSession?: string) {
  const conn = await db
  const old: Metadata | undefined = await conn.get('projects', p.id)
  const previous = keys(old)
  const created: string[] = []
  let sources: Source[]
  try {
    const meta = await describe(p, previous, (data) => storeAudio(data, created))
    const peaks = old?.sources && old.track.key === p.track.key ? undefined : getPeaks(p.track.data)
    const tx = conn.transaction(['projects', 'settings', 'journal', 'audio'], 'readwrite')
    const writes: Promise<unknown>[] = [
      tx.objectStore('projects').put(meta, p.id),
      tx.objectStore('settings').put(p.id, 'current'),
      tx.done,
    ]
    if (peaks) writes.push(tx.objectStore('audio').put(peaks, peaksKey(p.id)))
    if (completedSession) writes.push(tx.objectStore('journal').delete(sessionRange(completedSession)))
    await Promise.all(writes)
    sources = meta.sources
  } catch (e) {
    await releaseAudio(created)
    throw e
  }
  // Never delete a source until the new timeline and recovery state have committed.
  for (const ref of sources) previous.delete(ref.key)
  await releaseAudio(previous)
  return sources
}

export async function listProjects(): Promise<Metadata[]> {
  const all: Metadata[] = await (await db).getAll('projects')
  return all.sort((a, b) => b.updated - a.updated)
}
export async function loadProject(id?: string): Promise<Project | undefined> {
  const conn = await db
  id ??= await conn.get('settings', 'current')
  if (!id) return
  const meta: Metadata = await conn.get('projects', id)
  if (!meta) return
  const project = await hydrate(meta, getAudio)
  restorePeaks(project.track.data, await conn.get('audio', peaksKey(id)))
  return project
}

export async function deleteProject(id: string) {
  const conn = await db
  const meta: Metadata | undefined = await conn.get('projects', id)
  if (!meta) return
  const tx = conn.transaction(['projects', 'audio'], 'readwrite')
  await Promise.all([
    tx.objectStore('projects').delete(id),
    tx.objectStore('audio').delete(peaksKey(id)),
    tx.done,
  ])
  await releaseAudio(keys(meta))
}
async function releaseAudio(keys: Iterable<string>) {
  const dir = await disk
  const conn = await db
  for (const key of keys) {
    if (dir) await dir.removeEntry(key).catch(() => {})
    await conn.delete('audio', key).catch(() => {})
  }
}

const sessionRange = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])
export function journalWriter(onError: () => void) {
  const id = uid()
  let count = 0,
    failed = false
  let pending = Promise.resolve()
  function append(data: Float32Array) {
    const index = count++
    pending = pending
      .then(async () => {
        await (await db).put('journal', data, [id, index])
      })
      .catch(() => {
        if (!failed) onError()
        failed = true
      })
  }
  return {
    id,
    append,
    drain: () => pending,
    clear: async () => {
      await pending
      await (await db).delete('journal', sessionRange(id))
    },
  }
}

export async function recoverSessions() {
  const conn = await db
  const keys = (await conn.getAllKeys('journal')) as [string, number][]
  const sessions = new Set(keys.map(([id]) => id))
  for (const id of sessions) {
    const blocks: Float32Array[] = await conn.getAll('journal', sessionRange(id))
    const data = new Float32Array(blocks.reduce((n, b) => n + b.length, 0))
    let pos = 0
    for (const block of blocks) {
      data.set(block, pos)
      pos += block.length
    }
    const p = newProject('복구된 녹음')
    p.track = emptyTrack(data)
    p.takes = [{ key: p.track.key, data, name: '복구 원본' }]
    await saveProject(p, id)
  }
  return sessions.size
}
