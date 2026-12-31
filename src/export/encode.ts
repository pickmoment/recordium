import { encodeWav } from '../audio/export'
import { normalize } from './loudness'

import { formats, type Format } from './formats'
export type { Format } from './formats'
export interface EncodeJob {
  pcm: Float32Array
  rate: number
  format: Format
  targetLUFS: number | null
  quality?: number
}

async function mp3(pcm: Float32Array, rate: number, bitrate = 192) {
  const { Mp3Encoder } = await import('@breezystack/lamejs')
  const encoder = new Mp3Encoder(1, rate, bitrate)
  const buffers: Uint8Array<ArrayBuffer>[] = []
  const samples = new Int16Array(1152)
  for (let start = 0; start < pcm.length; start += samples.length) {
    const length = Math.min(samples.length, pcm.length - start)
    for (let i = 0; i < length; i++) {
      samples[i] = Math.max(-32768, Math.min(32767, Math.round(pcm[start + i] * 32768)))
    }
    const encoded = encoder.encodeBuffer(samples.subarray(0, length))
    if (encoded.length) buffers.push(new Uint8Array(encoded))
  }
  buffers.push(new Uint8Array(encoder.flush()))
  return new Blob(buffers, { type: 'audio/mpeg' })
}

export async function encode({
  pcm,
  rate,
  format,
  targetLUFS,
  quality = formats[format].initial,
}: EncodeJob): Promise<Blob> {
  if (!formats[format].options.includes(quality)) throw new Error('파일 형식에 맞는 음질을 선택하세요.')
  if (targetLUFS !== null) normalize(pcm, rate, targetLUFS)
  if (format === 'flac') return (await import('./flac')).encodeFlac(pcm, rate, quality === 16 ? 16 : 24)
  if (format === 'mp3') return mp3(pcm, rate, quality)
  if (format === 'wav') return encodeWav(pcm, rate, quality === 16 || quality === 24 ? quality : 32)
  return (await import('./compressed')).compressed(pcm, rate, format, quality)
}
