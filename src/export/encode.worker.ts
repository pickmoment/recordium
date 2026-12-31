import { encode, type EncodeJob } from './encode'

self.onmessage = async ({ data }: MessageEvent<EncodeJob>) => {
  try {
    // WebCodecs does not expose AAC priming. Select the bundled encoder in
    // this single-use worker so the M4A edit list uses the actual delay.
    if (data.format === 'm4a' || data.format === 'aac')
      Object.defineProperty(self, 'AudioEncoder', { value: undefined })
    self.postMessage(await encode(data))
  } catch (error) {
    self.postMessage(error instanceof Error ? error.message : '파일 인코딩에 실패했습니다.')
  }
}
