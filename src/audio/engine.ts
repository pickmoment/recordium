import workletUrl from './voice.worklet.ts?worker&url'
import { calibrateVoice } from './calibration'
import { clamp, defaultEffects, type Effects } from './effects'
import type { Command, Reply } from './protocol'

import { rate as RATE } from '../projects/rate'

interface Playback {
  node: AudioBufferSourceNode
  start: number
  from: number
  to: number
}

interface Recording {
  buffer: Float32Array
  frames: number
  onChunk?: (chunk: Float32Array) => void
  stopping?: Promise<Float32Array>
  finish?: () => void
}

async function createGraph(context: AudioContext, receive: (reply: Reply) => void) {
  if (!context.audioWorklet)
    throw new Error('AudioWorklet을 사용할 수 없습니다. HTTPS 또는 localhost에서 열어 주세요.')
  await context.audioWorklet.addModule(workletUrl)
  const mic = context.createGain()
  mic.channelCountMode = 'explicit'
  mic.channelCount = 1
  const raw = context.createAnalyser()
  const processed = context.createAnalyser()
  for (const analyser of [raw, processed]) {
    analyser.fftSize = 4096
    analyser.minDecibels = -100
    analyser.maxDecibels = 0
    analyser.smoothingTimeConstant = 0.65
  }
  const processor = new AudioWorkletNode(context, 'recordium-voice', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
  })
  processor.port.onmessage = ({ data }: MessageEvent<Reply>) => receive(data)
  const out = context.createGain()
  out.gain.value = 0
  mic.connect(raw).connect(processor).connect(processed)
  const low = context.createBiquadFilter()
  const high = context.createBiquadFilter()
  low.type = 'lowpass'
  high.type = 'highpass'
  low.Q.value = high.Q.value = -3
  processed.connect(out).connect(context.destination)
  // Solo is a temporary listening aid. The captured PCM and export graph never pass through it.
  function solo(band: [number, number] | null) {
    processed.disconnect()
    high.disconnect()
    low.disconnect()
    if (band) {
      high.frequency.value = band[0]
      low.frequency.value = band[1]
      processed.connect(high).connect(low).connect(out)
    } else processed.connect(out)
  }
  const send = (command: Command) => processor.port.postMessage(command)
  return { context, mic, raw, processed, processor, out, send, solo }
}

type Graph = Awaited<ReturnType<typeof createGraph>>

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop()
}

export class AudioEngine {
  readonly sampleRate = RATE
  onDeviceLost: (() => void) | null = null
  private graph: Graph | null = null
  private initializing?: Promise<Graph>
  private input?: MediaStreamAudioSourceNode
  private device?: string
  private deviceRequest = 0
  private playRequest = 0
  private settings = defaultEffects
  private monitoring = false
  private soloBand: [number, number] | null = null
  private recording?: Recording
  private playback?: Playback
  private lastTime = 0

  get raw() {
    return this.graph?.raw ?? null
  }
  get processed() {
    return this.graph?.processed ?? null
  }
  get connected() {
    return this.input?.mediaStream.getAudioTracks()[0]?.readyState === 'live'
  }
  get inputTrack() {
    return this.input?.mediaStream.getAudioTracks()[0]
  }
  /** Live read-only view for waveform drawing. No per-frame PCM copy. */
  get recorded() {
    return this.recording ? this.recording.buffer.subarray(0, this.recording.frames) : new Float32Array()
  }

  private receive = (reply: Reply) => {
    const recording = this.recording
    if (!recording) return
    if (reply.type === 'chunk') {
      const end = recording.frames + reply.pcm.length
      if (end > recording.buffer.length) {
        const expanded = new Float32Array(Math.max(end, Math.ceil(recording.buffer.length * 1.4)))
        expanded.set(recording.buffer)
        recording.buffer = expanded
      }
      recording.buffer.set(reply.pcm, recording.frames)
      recording.frames = end
      recording.onChunk?.(reply.pcm)
    } else recording.finish?.()
  }

  private async ready() {
    if (!this.initializing) {
      const context = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' })
      // Run within the user gesture, before loading the worklet module.
      const pending = Promise.all([createGraph(context, this.receive), context.resume()])
        .then(([graph]) => {
          if (this.initializing !== pending) throw new Error('오디오 초기화가 취소되었습니다.')
          this.graph = graph
          graph.solo(this.soloBand)
          this.setEffects(this.settings)
          this.syncRouting()
          return graph
        })
        .catch((error) => {
          if (this.initializing === pending) this.initializing = undefined
          void context.close()
          throw error
        })
      this.initializing = pending
    }
    const graph = await this.initializing
    if (graph.context.state !== 'running') await graph.context.resume()
    return graph
  }

  async connect(deviceId?: string) {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error('마이크를 사용하려면 HTTPS 또는 localhost에서 열어 주세요.')
    if (this.connected && this.device === deviceId) {
      await this.ready()
      return
    }
    if (this.recording) throw new Error('녹음을 종료한 뒤 마이크를 변경해 주세요.')
    const request = ++this.deviceRequest
    const graph = await this.ready()
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        autoGainControl: false,
        noiseSuppression: false,
        channelCount: { ideal: 1 },
        sampleRate: { ideal: RATE },
      },
    })
    try {
      if (request !== this.deviceRequest || this.recording)
        throw new Error('마이크 연결 요청이 취소되었습니다.')
      const input = graph.context.createMediaStreamSource(stream)
      input.connect(graph.mic)
      this.releaseInput()
      this.input = input
      this.device = deviceId
      stream.getAudioTracks()[0].onended = () => {
        if (this.input !== input) return
        this.releaseInput()
        this.onDeviceLost?.()
      }
    } catch (error) {
      stopTracks(stream)
      throw error
    }
  }

  private releaseInput() {
    if (!this.input) return
    this.input.disconnect()
    stopTracks(this.input.mediaStream)
    this.input = undefined
    this.device = undefined
  }

  disconnect() {
    ++this.deviceRequest
    this.releaseInput()
  }

  // Only one source passes through the DSP. The mic can never leak into playback.
  private syncRouting() {
    if (!this.graph) return
    this.graph.mic.gain.value = this.playback ? 0 : 1
    this.graph.out.gain.value = this.playback || this.monitoring ? 1 : 0
  }

  monitor(enabled: boolean) {
    this.monitoring = enabled
    this.syncRouting()
  }

  solo(band: [number, number] | null) {
    this.soloBand = band
    this.graph?.solo(band)
  }

  setEffects(settings: Effects) {
    this.settings = { ...settings }
    this.graph?.send({ type: 'effects', settings: this.settings })
  }

  async startRecording(onChunk?: (chunk: Float32Array) => void) {
    if (!this.connected) await this.connect()
    const graph = await this.ready()
    if (this.recording) throw new Error('이미 녹음 중입니다.')
    if (!this.connected) throw new Error('마이크 연결을 확인해 주세요.')
    this.stop()
    this.recording = { buffer: new Float32Array(RATE * 2), frames: 0, onChunk }
    graph.send({ type: 'start' })
  }

  pauseRecording(paused: boolean) {
    if (this.recording) this.graph?.send({ type: 'pause', paused })
  }

  async stopRecording(): Promise<Float32Array> {
    const recording = this.recording
    if (!recording) return new Float32Array()
    if (!recording.stopping) {
      // Waiting for the worklet's acknowledgement preserves a short final block.
      recording.stopping = new Promise<Float32Array>((resolve) => {
        const timeout = setTimeout(() => recording.finish?.(), 2000)
        recording.finish = () => {
          clearTimeout(timeout)
          this.recording = undefined
          resolve(recording.buffer.subarray(0, recording.frames))
        }
        this.graph?.send({ type: 'stop' })
      })
    }
    return recording.stopping
  }

  async play(data: Float32Array, fromSeconds: number, toSeconds: number, onEnd: () => void, loop = false) {
    this.stop()
    const token = this.playRequest
    const graph = await this.ready()
    if (token !== this.playRequest) return
    if (this.recording) throw new Error('녹음을 종료한 뒤 재생해 주세요.')
    const first = clamp(Math.round(fromSeconds * RATE), 0, data.length)
    const last = clamp(Math.round(toSeconds * RATE), 0, data.length)
    if (last <= first) {
      onEnd()
      return
    }
    const from = first / RATE,
      to = last / RATE
    const node = graph.context.createBufferSource()
    // A short punch-in preview should only allocate its selected range.
    const buffer = graph.context.createBuffer(1, last - first, RATE)
    buffer.getChannelData(0).set(data.subarray(first, last))
    node.buffer = buffer
    node.loop = loop
    node.connect(graph.raw)
    node.onended = () => {
      if (this.playback?.node !== node) return
      this.lastTime = to
      this.playback = undefined
      node.disconnect()
      this.syncRouting()
      onEnd()
    }
    graph.send({ type: 'reset' })
    const start = graph.context.currentTime
    this.playback = { node, start, from, to }
    this.syncRouting()
    node.start(start)
  }

  get position() {
    if (!this.playback) return this.lastTime
    const { start, from, to, node } = this.playback
    const elapsed = Math.max(0, node.context.currentTime - start)
    return node.loop ? from + (elapsed % (to - from)) : Math.min(to, from + elapsed)
  }

  stop() {
    ++this.playRequest
    if (!this.playback) return
    this.lastTime = this.position
    const { node } = this.playback
    this.playback = undefined
    node.onended = null
    node.stop()
    node.disconnect()
    this.syncRouting()
  }

  async calibrate(onStep: (step: 'noise' | 'voice') => void) {
    if (!this.connected) await this.connect()
    const graph = await this.ready()
    if (this.recording) throw new Error('녹음을 종료한 뒤 측정해 주세요.')
    this.stop()
    const input = this.input
    // Isolate long-FFT calibration from the UI meter and its smoothing.
    const analyser = graph.context.createAnalyser()
    analyser.smoothingTimeConstant = 0
    graph.mic.connect(analyser)
    try {
      return await calibrateVoice(
        analyser,
        onStep,
        () => this.connected && this.input === input && !this.playback && !this.recording,
      )
    } finally {
      graph.mic.disconnect(analyser)
    }
  }

  dispose() {
    this.stop()
    this.disconnect()
    this.recording?.finish?.()
    this.recording = undefined
    this.monitoring = false
    this.graph?.send({ type: 'dispose' })
    this.graph?.processor.port.close()
    void this.graph?.context.close()
    this.graph = null
    this.initializing = undefined
  }
}
