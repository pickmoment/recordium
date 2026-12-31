import { clamp, type Effects } from './effects'

export async function renderAudio(data: Float32Array, rate: number, effects: Effects): Promise<Float32Array> {
  if (effects.bypass || !data.length) return data.slice()
  const worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise<Float32Array>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Float32Array>) => resolve(data)
      worker.onerror = (event) => reject(new Error(event.message || '음성 보정에 실패했습니다.'))
      // The worker receives its own copy. The original must stay playable.
      worker.postMessage({ pcm: data, rate, effects })
    })
  } finally {
    worker.terminate()
  }
}

/** Uncompressed mono WAV. 32-bit exports use IEEE float with a fact chunk. */
export function encodeWav(data: Float32Array, rate: number, depth: 16 | 24 | 32): Blob {
  const bytes = depth / 8
  const size = bytes * data.length
  const header = new DataView(new ArrayBuffer(depth === 32 ? 56 : 44))
  const padding = size % 2
  if (size + padding + header.byteLength - 8 > 0xffffffff)
    throw new RangeError('WAV 파일이 4GB를 초과합니다.')
  function tag(at: number, text: string) {
    for (let i = 0; i < text.length; i++) header.setUint8(at + i, text.charCodeAt(i))
  }
  tag(0, 'RIFF')
  header.setUint32(4, header.byteLength + size + padding - 8, true)
  tag(8, 'WAVE')
  tag(12, 'fmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, depth === 32 ? 3 : 1, true)
  header.setUint16(22, 1, true)
  header.setUint32(24, rate, true)
  header.setUint32(28, rate * bytes, true)
  header.setUint16(32, bytes, true)
  header.setUint16(34, depth, true)
  if (depth === 32) {
    tag(36, 'fact')
    header.setUint32(40, 4, true)
    header.setUint32(44, data.length, true)
  }
  tag(header.byteLength - 8, 'data')
  header.setUint32(header.byteLength - 4, size, true)
  const parts: BlobPart[] = [header]
  const scale = 2 ** (depth - 1)
  const stride = 1 << 18
  for (let start = 0; start < data.length; start += stride) {
    const length = Math.min(data.length - start, stride)
    const block = new DataView(new ArrayBuffer(length * bytes))
    for (let i = 0; i < length; i++) {
      const value = data[start + i]
      if (depth === 32) block.setFloat32(i * bytes, value, true)
      else {
        const pcm = clamp(Math.round(value * scale), -scale, scale - 1)
        block.setInt16(i * bytes, pcm, true)
        if (depth === 24) block.setUint8(i * bytes + 2, pcm >> 16)
      }
    }
    parts.push(new Blob([block]))
  }
  if (padding) parts.push(new Uint8Array(1))
  return new Blob(parts, { type: 'audio/wav' })
}
