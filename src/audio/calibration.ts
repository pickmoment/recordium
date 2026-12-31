import { clamp, type Effects } from './effects'
import { detectHum, type Hum } from './hum'

export interface Measurement {
  rms: number
  peak: number
  rumble: number
  body: number
  speech: number
  treble: number
  hum?: Hum
}

function measure(
  analyser: AnalyserNode,
  time: Float32Array<ArrayBuffer>,
  spectrum: Float32Array<ArrayBuffer>,
) {
  analyser.getFloatTimeDomainData(time)
  analyser.getFloatFrequencyData(spectrum)
  let power = 0,
    peak = 0
  for (const value of time) {
    power += value * value
    peak = Math.max(peak, Math.abs(value))
  }
  const width = analyser.context.sampleRate / analyser.fftSize
  function band(from: number, to: number) {
    let sum = 0
    for (let i = Math.ceil(from / width); i < Math.ceil(to / width); i++) sum += 10 ** (spectrum[i] / 10)
    return sum
  }
  return {
    rms: Math.sqrt(power / time.length),
    peak,
    rumble: band(20, 95),
    body: band(180, 500),
    speech: band(100, 4500),
    treble: band(5000, 10000),
    hum: detectHum(spectrum, width),
  }
}

const db = (value: number) => 20 * Math.log10(Math.max(value, 0.000001))

export function recommendations(quiet: Measurement[], speaking: Measurement[]): Partial<Effects> {
  const valid = (frame: Measurement) =>
    Object.values(frame).every((value) => Number.isFinite(value) && value >= 0)
  quiet = quiet.filter(valid)
  speaking = speaking.filter(valid)
  if (quiet.length < 8 || speaking.length < 12) {
    throw new Error('측정 시간이 부족합니다. 창을 열어 둔 상태에서 다시 시도해 주세요.')
  }
  if (speaking.every((frame) => frame.peak === 0)) {
    throw new Error('마이크 신호가 없습니다. 시스템 입력 장치와 음소거를 확인하세요.')
  }
  const average = (samples: Measurement[], field: Exclude<keyof Measurement, 'hum'>) =>
    samples.reduce((sum, sample) => sum + sample[field], 0) / samples.length
  const noise = [...quiet].sort((a, b) => a.rms - b.rms)[Math.floor(quiet.length / 2)]
  const noiseDb = db(noise.rms)
  // A usable voice frame must exceed the room floor and have substantial
  // speech-band energy. This rejects isolated knocks and broadband hiss.
  const voiced = speaking.filter(
    (frame) => db(frame.rms) > Math.max(-64, noiseDb + 6) && frame.speech > 0.04 * frame.rms ** 2,
  )
  if (voiced.length < Math.max(6, speaking.length * 0.15)) {
    throw new Error('목소리와 주변 소리의 차이가 작습니다. 마이크를 가까이 두고 다시 읽어 주세요.')
  }
  if (speaking.filter((frame) => frame.peak >= 0.999).length >= 3) {
    throw new Error('입력 소리가 너무 큽니다. 마이크 입력 음량을 낮춘 뒤 다시 측정해 주세요.')
  }
  const ordered = voiced.sort((a, b) => b.rms - a.rms)
  const loud = ordered.slice(0, Math.ceil(ordered.length * 0.4))
  const voiceDb = db(average(loud, 'rms'))
  const peakDb = db(Math.max(...speaking.map((frame) => frame.peak)))
  const speech = Math.max(1e-10, average(loud, 'speech'))
  const rumble = average(quiet, 'rumble') > average(quiet, 'speech') * 0.4
  const hum = ([50, 60] as const).find(
    (hz) => quiet.filter((frame) => frame.hum === hz).length >= quiet.length * 0.7,
  )
  return {
    bypass: false,
    hum: hum ?? 0,
    highpass: rumble ? 95 : 65,
    noise: clamp(Math.round((Math.min(noiseDb + 8, voiceDb - 15) + 58) / 0.26), 0, 80),
    mid: average(loud, 'body') / speech > 0.6 ? -2 : -0.5,
    deess: average(loud, 'treble') / speech > 0.07 ? 58 : 28,
    compression: peakDb - voiceDb > 14 ? 60 : 32,
    gain: clamp(Math.round(Math.min(-6 - peakDb, -19 - voiceDb)), -9, 12),
  }
}

export async function calibrateVoice(
  analyser: AnalyserNode,
  onStep: (step: 'noise' | 'voice') => void,
  isActive: () => boolean,
) {
  async function listen(step: 'noise' | 'voice', duration: number) {
    analyser.fftSize = step === 'noise' ? 32768 : 4096
    const wave = new Float32Array(analyser.fftSize)
    const bins = new Float32Array(analyser.frequencyBinCount)
    const warmup = Math.max(250, (1000 * analyser.fftSize) / analyser.context.sampleRate)
    onStep(step)
    const start = performance.now()
    const frames: Measurement[] = []
    do {
      await new Promise((resolve) => setTimeout(resolve, 60))
      if (!isActive()) throw new Error('마이크 연결이 변경되어 측정을 취소했습니다.')
      if (performance.now() - start > warmup) frames.push(measure(analyser, wave, bins))
    } while (performance.now() - start < duration)
    return frames
  }
  return recommendations(await listen('noise', 3000), await listen('voice', 5000))
}
