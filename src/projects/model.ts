import { defaultEffects, type Effects } from '../audio'
import type { Cue } from '../prompter'
import type { Range } from '../editor'
import { moveRegions, type TakeRegion } from '../takes/regions'

import { rate } from './rate'
export { rate }
export const uid = () => crypto.randomUUID()
export interface Take {
  key: string
  name: string
  data: Float32Array
  line?: number
  group?: string
  snapshot?: boolean
  markers?: number[]
}
export interface Track {
  key: string
  data: Float32Array
  markers: number[]
  cues: Cue[]
  regions?: TakeRegion[]
}
export interface Project {
  id: string
  name: string
  sample: boolean
  updated: number
  track: Track
  effects: Effects
  text: string
  takes: Take[]
}
export const emptyTrack = (data: Float32Array = new Float32Array()): Track => ({
  key: uid(),
  data,
  markers: [],
  cues: [],
})
export function newProject(name = '새 녹음'): Project {
  return {
    id: uid(),
    name,
    sample: false,
    updated: Date.now(),
    track: emptyTrack(),
    effects: { ...defaultEffects },
    text: '',
    takes: [],
  }
}
export const lengthOf = (data: Float32Array) => data.length / rate

export function formatTime(s: number) {
  const ms = Math.max(0, Math.round(s * 1000))
  const pair = (n: number) => String(Math.floor(n)).padStart(2, '0')
  return pair(ms / 60000) + ':' + pair((ms / 1000) % 60) + '.' + String(ms % 1000).padStart(3, '0')
}

export function adjustTrack(
  track: Track,
  data: Float32Array,
  span: Range,
  mode: 'trim' | 'splice' | 'same',
): Track {
  const out = { ...track, key: uid(), data }
  const { start, end } = span
  const duration = lengthOf(data)
  const shift = duration - lengthOf(track.data)
  const mapTime = (time: number, isEnd = false) => {
    if (mode === 'same') return time
    if (mode === 'trim') return Math.min(duration, Math.max(0, time - start))
    if (time < start || (isEnd && time === start)) return time
    if (time >= end) return time + shift
    // Stretch cue boundaries proportionally when a selection spans several sentences.
    return start + ((time - start) / (end - start)) * Math.max(0, end - start + shift)
  }
  out.regions = moveRegions(track.regions, span, mode, mapTime)
  if (mode === 'same') return out
  out.cues = track.cues
    .map((c) => ({ ...c, start: mapTime(c.start), end: mapTime(c.end, true) }))
    .filter((c) => c.end > c.start + 0.001)
  out.markers = Array.from(
    new Set(
      track.markers
        .filter((t) => mode === 'trim' || t <= start || t >= end)
        .map((t) => mapTime(t))
        .filter((t) => t > 0 && t < duration),
    ),
  )
  return out
}

export async function decode(blob: Blob) {
  const ctx = new OfflineAudioContext(1, 1, rate)
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer())
  const mono = new Float32Array(audio.length)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const samples = audio.getChannelData(c)
    for (let i = 0; i < samples.length; i++) mono[i] += samples[i] / audio.numberOfChannels
  }
  return mono
}

export async function example() {
  const p = newProject('도시의 아침')
  const res = await fetch(import.meta.env.BASE_URL + 'morning.mp3')
  p.track = emptyTrack(await decode(await res.blob()))
  p.sample = true
  p.text =
    '아침 여섯 시. 아직 도시가 잠에서 깨기 전입니다.\n창문을 조금 열어 보면, 멀리서 새소리가 들려옵니다.\n골목 끝 작은 빵집에선, 첫 번째 빵이 오븐에서 나옵니다.\n오늘은 평소보다 천천히 걸으며, 이 도시의 아침을 기록해 보려 합니다.'
  const points = [0, 1.15, 4.32, 9.79, 15.86, lengthOf(p.track.data)]
  p.track.cues = points.slice(1).map((end, line) => ({ line, start: points[line], end }))
  return p
}
