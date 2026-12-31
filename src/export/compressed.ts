import type { StreamEncoder } from '@audio/encode-aac'
import type { Format } from './formats'

type Compressed = Exclude<Format, 'wav' | 'flac' | 'mp3'>
const mime = {
  aac: 'audio/aac',
  m4a: 'audio/mp4',
  opus: 'audio/ogg; codecs=opus',
  webm: 'audio/webm; codecs=opus',
  ogg: 'audio/ogg; codecs=vorbis',
}

async function open(format: Compressed, sampleRate: number, quality: number): Promise<StreamEncoder> {
  const options = { sampleRate, bitrate: quality, channels: 1 }
  switch (format) {
    case 'aac':
      return (await import('@audio/encode-aac')).default(options)
    case 'm4a':
      return (await import('@audio/encode-mp4')).default({ ...options, codec: 'aac' })
    case 'opus':
      return (await import('@audio/encode-opus')).default(options)
    case 'webm':
      return (await import('@audio/encode-webm')).default(options)
    case 'ogg':
      return (await import('@audio/encode-ogg')).default({ sampleRate, channels: 1, quality })
  }
}

export async function compressed(pcm: Float32Array, rate: number, format: Compressed, quality: number) {
  const encoder = await open(format, rate, quality)
  const parts: Uint8Array<ArrayBuffer>[] = []
  try {
    const block = 16384
    for (let i = 0; i < pcm.length; i += block) {
      const bytes = await encoder.encode([pcm.subarray(i, i + block)])
      if (bytes.length) parts.push(bytes as Uint8Array<ArrayBuffer>)
    }
    parts.push((await encoder.flush()) as Uint8Array<ArrayBuffer>)
    const blob = new Blob(parts, { type: mime[format] })
    if (!blob.size) throw new Error('인코더가 오디오 파일을 생성하지 못했습니다.')
    return blob
  } finally {
    encoder.free()
  }
}
