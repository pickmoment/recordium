export interface Effects {
  bypass: boolean
  hum?: 0 | 50 | 60
  highpass: number
  lowpass: number
  bass: number
  mid: number
  presence: number
  noise: number
  deess: number
  compression: number
  gain: number
}

const neutral: Effects = {
  bypass: false,
  highpass: 0,
  lowpass: 0,
  bass: 0,
  mid: 0,
  presence: 0,
  noise: 0,
  deess: 0,
  compression: 0,
  gain: 0,
  hum: 0,
}

export const defaultEffects: Effects = {
  ...neutral,
  highpass: 75,
  lowpass: 18000,
  mid: -1.5,
  presence: 2,
  noise: 35,
  deess: 38,
  compression: 45,
}

export const presets: Record<string, Effects> = {
  내레이션: defaultEffects,
  내추럴: { ...neutral, highpass: 60, deess: 12, noise: 15, compression: 20 },
  팟캐스트: { ...defaultEffects, highpass: 65, bass: 2, presence: 1, compression: 65, deess: 50 },
  오디오북: { ...defaultEffects, bass: 1, mid: -0.5, presence: 0.5, compression: 35, deess: 50 },
  강의: { ...defaultEffects, highpass: 100, bass: -1, presence: 3, noise: 52, compression: 60 },
  따뜻하게: { ...defaultEffects, highpass: 60, bass: 2.5, mid: 0, presence: -1, deess: 55 },
  선명하게: { ...defaultEffects, bass: -1, mid: -2.5, presence: 3, deess: 25 },
  원본: { ...neutral, bypass: true },
}

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}
