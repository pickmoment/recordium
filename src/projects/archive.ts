import { defaultEffects } from '../audio'
import { type Project, uid, rate } from './model'
import { migrateLibrary } from '../takes/library'

const magic = 'Recordium-1'
export function archive(p: Project) {
  const { data, ...track } = p.track
  const takes = p.takes.map(({ data, ...t }) => ({ ...t, size: data.length }))
  const header = new TextEncoder().encode(
    JSON.stringify({ magic, project: { ...p, track, takes }, size: data.length }),
  )
  const size = new DataView(new ArrayBuffer(4))
  size.setUint32(0, header.length, true)
  return new Blob(
    [
      size,
      header,
      data as Float32Array<ArrayBuffer>,
      ...p.takes.map((t) => t.data as Float32Array<ArrayBuffer>),
    ],
    { type: 'application/octet-stream' },
  )
}

export async function restore(blob: Blob): Promise<Project> {
  const bytes = await blob.arrayBuffer()
  const invalid = new Error('올바른 Recordium 백업 파일을 선택하세요.')
  const headerSize = new DataView(bytes).getUint32(0, true)
  let offset = 4 + headerSize
  if (offset > bytes.byteLength) throw invalid
  const parsed = JSON.parse(new TextDecoder().decode(bytes.slice(4, offset)))
  const p: Project = parsed.project
  if (
    parsed.magic !== magic ||
    typeof p?.name !== 'string' ||
    typeof p.text !== 'string' ||
    !Array.isArray(p.takes) ||
    !Array.isArray(p.track?.markers) ||
    !p.track.markers.every(Number.isFinite) ||
    !Array.isArray(p.track.cues) ||
    !p.track.cues.every(
      (c) => Number.isFinite(c?.start) && Number.isFinite(c?.end) && Number.isInteger(c?.line),
    )
  )
    throw invalid
  if (!p.effects || ![0, 50, 60].includes(p.effects.hum ?? 0)) throw invalid
  p.effects.hum ??= 0
  for (const [key, value] of Object.entries(defaultEffects)) {
    const v = p.effects?.[key as keyof typeof defaultEffects]
    if (typeof v !== typeof value || (typeof v === 'number' && !Number.isFinite(v))) throw invalid
  }
  const read = (n: number) => {
    if (!Number.isSafeInteger(n) || n < 0 || offset + n * 4 > bytes.byteLength) throw invalid
    const data = new Float32Array(bytes.slice(offset, offset + n * 4))
    offset += n * 4
    return data
  }
  const track = { ...p.track, data: read(parsed.size) }
  const raw = p.takes.map((t) => {
    if (
      typeof t.name !== 'string' ||
      typeof t.key !== 'string' ||
      (t.group !== undefined && typeof t.group !== 'string') ||
      (t.markers !== undefined && (!Array.isArray(t.markers) || !t.markers.every(Number.isFinite)))
    )
      throw invalid
    const data = read((t as typeof t & { size: number }).size)
    const shared =
      t.key === track.key && data.length === track.data.length && data.every((v, i) => v === track.data[i])
    return { ...t, data: shared ? track.data : data }
  })
  const restored = migrateLibrary({ ...p, track, takes: raw })
  const keys = new Map(restored.takes.map((t) => [t.key, uid()]))
  const takes = restored.takes.map((t) => ({ ...t, group: t.group ?? t.key, key: keys.get(t.key)! }))
  if (!Array.isArray(restored.track.regions)) throw invalid
  const regions = restored.track.regions.map((r) => {
    if (
      typeof r?.id !== 'string' ||
      !Number.isFinite(r.start) ||
      !Number.isFinite(r.end) ||
      r.start < 0 ||
      r.end <= r.start ||
      r.end > track.data.length / rate + 0.001 ||
      !Number.isFinite(r.gain ?? 0)
    )
      throw invalid
    return { ...r, active: r.active ? keys.get(r.active) : undefined }
  })
  return { ...p, id: uid(), track: { ...track, key: uid(), regions }, takes, sample: false }
}
export function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
