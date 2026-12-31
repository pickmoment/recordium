import createEncoder from '@audio/encode-flac'

export async function encodeFlac(pcm: Float32Array, sampleRate: number, bitDepth: 16 | 24) {
  const encoder = await createEncoder({
    sampleRate,
    channels: 1,
    bitDepth,
    frames: pcm.length,
    compression: 5,
  })
  try {
    const parts: Uint8Array<ArrayBuffer>[] = []
    const block = 65536
    for (let i = 0; i < pcm.length; i += block) {
      const piece = encoder.encode([pcm.subarray(i, i + block)])
      if (piece.length) parts.push(piece as Uint8Array<ArrayBuffer>)
    }
    parts.push(encoder.flush() as Uint8Array<ArrayBuffer>)
    const header = encoder.head?.()
    if (!header || parts[0].length < header.length) throw new Error('FLAC 헤더를 완성할 수 없습니다.')
    parts[0].set(header)
    return new Blob(parts, { type: 'audio/flac' })
  } finally {
    encoder.free()
  }
}
