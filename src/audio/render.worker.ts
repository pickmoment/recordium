import { createVoiceProcessor } from './dsp'
import type { Effects } from './effects'

self.onmessage = ({ data }: MessageEvent<{ pcm: Float32Array; rate: number; effects: Effects }>) => {
  const { pcm, rate, effects } = data
  const render = createVoiceProcessor(rate, effects)
  for (let i = 0; i < pcm.length; i++) pcm[i] = render(pcm[i])
  self.postMessage(pcm, { transfer: [pcm.buffer] })
}
