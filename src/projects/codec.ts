import { encodeInWorker } from '../export'
import { rate } from './rate'

export type Encoding = { format: 'pcm32' } | { format: 'flac24'; parts: number[] }
const block = 60 * rate
const invalid = () => new Error('저장된 오디오의 길이나 형식이 올바르지 않습니다.')

async function decodePart(blob: Blob, frames: number) {
  const ctx = new OfflineAudioContext(1, 1, rate)
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer())
  if (audio.numberOfChannels !== 1 || audio.length !== frames || audio.sampleRate !== rate) throw invalid()
  return audio.getChannelData(0)
}

// Bound temporary memory even for long sessions. Each part is a complete
// FLAC stream, so native Web Audio never has to decode the whole file at once.
export async function pack(data: Float32Array): Promise<{ blob: Blob; encoding: Encoding }> {
  const raw = () => ({
    blob: new Blob([data as Float32Array<ArrayBuffer>]),
    encoding: { format: 'pcm32' as const },
  })
  if (!data.length || !globalThis.OfflineAudioContext) return raw()
  const parts: Blob[] = []
  try {
    for (let i = 0; i < data.length; i += block) {
      const input = data.subarray(i, i + block)
      for (let j = 0; j < input.length; j++) if (!(input[j] >= -1 && input[j] <= 1)) return raw()
      const blob = await encodeInWorker({
        pcm: input.slice(),
        rate,
        format: 'flac',
        quality: 24,
        targetLUFS: null,
      })
      const check = await decodePart(blob, input.length)
      for (let j = 0; j < input.length; j++) {
        const expected = Math.min(8388607, Math.floor(input[j] * 8388608 + 0.5)) / 8388608
        if (check[j] !== expected) throw invalid()
      }
      parts.push(blob)
    }
    return { blob: new Blob(parts), encoding: { format: 'flac24', parts: parts.map((b) => b.size) } }
  } catch (error) {
    console.warn('FLAC을 검증할 수 없어 원본 PCM을 저장합니다.', error)
    return raw()
  }
}

export async function unpack(blob: Blob, encoding: Encoding, frames: number) {
  if (encoding.format === 'pcm32') {
    if (blob.size !== frames * 4) throw invalid()
    return new Float32Array(await blob.arrayBuffer())
  }
  if (
    encoding.parts.length !== Math.ceil(frames / block) ||
    encoding.parts.reduce((n, b) => n + b, 0) !== blob.size
  )
    throw invalid()
  const data = encoding.parts.length === 1 ? undefined : new Float32Array(frames)
  let offset = 0
  for (const [i, size] of encoding.parts.entries()) {
    const pcm = await decodePart(blob.slice(offset, offset + size), Math.min(block, frames - i * block))
    if (!data) return pcm
    data.set(pcm, i * block)
    offset += size
  }
  if (!data) throw invalid()
  return data
}
