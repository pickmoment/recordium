import { createVoiceProcessor } from './dsp'
import { defaultEffects } from './effects'
import type { Command, Reply } from './protocol'

// These globals belong to AudioWorkletGlobalScope, outside TypeScript's DOM lib.
declare const sampleRate: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, ctor: typeof AudioWorkletProcessor): void

const CHUNK_SAMPLES = 4096
const transition = Math.round(sampleRate * 0.012)

class VoiceProcessor extends AudioWorkletProcessor {
  private settings = defaultEffects
  private active = createVoiceProcessor(sampleRate, this.settings)
  private previous: typeof this.active | null = null
  private remaining = 0
  private pcm = new Float32Array(CHUNK_SAMPLES)
  private offset = 0
  private recording = false
  private paused = false
  private disposed = false

  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<Command>) => {
      switch (data.type) {
        case 'start':
          this.offset = 0
          this.recording = true
          this.paused = false
          break
        case 'pause':
          this.paused = data.paused
          if (this.paused) this.flush()
          break
        case 'stop':
          this.recording = false
          this.flush()
          this.port.postMessage({ type: 'stopped' } satisfies Reply)
          break
        case 'effects':
          this.previous = this.active
          this.remaining = transition
          this.settings = data.settings
          this.active = createVoiceProcessor(sampleRate, this.settings)
          break
        case 'reset':
          this.previous = null
          this.active = createVoiceProcessor(sampleRate, this.settings)
          break
        case 'dispose':
          this.disposed = true
      }
    }
  }

  private flush() {
    if (!this.offset) return
    const pcm = this.offset === this.pcm.length ? this.pcm : this.pcm.slice(0, this.offset)
    this.port.postMessage({ type: 'chunk', pcm } satisfies Reply, [pcm.buffer])
    this.offset = 0
    this.pcm = new Float32Array(CHUNK_SAMPLES)
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    const source = inputs[0]?.[0]
    const output = outputs[0][0]
    for (let i = 0; i < output.length; i++) {
      const sample = source?.[i] ?? 0
      if (source && this.recording && !this.paused) {
        this.pcm[this.offset++] = sample
        if (this.offset === this.pcm.length) this.flush()
      }
      const value = this.active(sample)
      if (this.previous) {
        output[i] = value + ((this.previous(sample) - value) * this.remaining) / transition
        if (--this.remaining <= 0) this.previous = null
      } else output[i] = value
    }
    return !this.disposed
  }
}

registerProcessor('recordium-voice', VoiceProcessor)
