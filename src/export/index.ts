import { renderAudio } from '../audio/export'
import type { Effects } from '../audio/effects'
import type { EncodeJob, Format } from './encode'

export type { Format } from './encode'

export async function exportAudio(
  data: Float32Array,
  rate: number,
  effects: Effects,
  format: Format,
  targetLUFS: number | null,
  quality?: number,
): Promise<Blob> {
  if (!data.length) throw new Error('내보낼 녹음이 없습니다.')
  if (targetLUFS !== null && !Number.isFinite(targetLUFS)) throw new Error('출력 음량을 확인해 주세요.')
  const pcm = await renderAudio(data, rate, effects)
  return encodeInWorker({ pcm, rate, format, targetLUFS, quality })
}

// The caller supplies a disposable buffer. Its ownership moves to the worker.
export async function encodeInWorker(job: EncodeJob) {
  const worker = new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise<Blob>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Blob | string>) => {
        if (typeof data === 'string') reject(new Error(data))
        else resolve(data)
      }
      worker.onerror = (event) => reject(new Error(event.message || '파일 변환에 실패했습니다.'))
      worker.postMessage(job, [job.pcm.buffer])
    })
  } finally {
    worker.terminate()
  }
}
