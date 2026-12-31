import { clamp, type Effects } from './effects'

type FilterType = 'highpass' | 'lowpass' | 'peak' | 'lowshelf' | 'notch'

// RBJ biquads, transposed direct form II. State persists across render quanta.
function filter(type: FilterType, rate: number, frequency: number, db = 0, q = Math.SQRT1_2) {
  const omega = 2 * Math.PI * clamp(frequency / rate, 0.0001, 0.49)
  const c = Math.cos(omega)
  const alpha = Math.sin(omega) / (2 * q)
  const a = 10 ** (clamp(db, -24, 24) / 40)
  let b0, b1, b2
  let a0 = 1 + alpha,
    a1 = -2 * c,
    a2 = 1 - alpha
  if (type === 'notch') {
    b0 = b2 = 1
    b1 = -2 * c
  } else if (type === 'peak') {
    b0 = 1 + alpha * a
    b1 = -2 * c
    b2 = 1 - alpha * a
    a0 = 1 + alpha / a
    a2 = 1 - alpha / a
  } else if (type === 'lowshelf') {
    const r = 2 * Math.sqrt(a) * alpha
    const u = a + 1 - (a - 1) * c,
      v = a + 1 + (a - 1) * c
    b0 = a * (u + r)
    b1 = 2 * a * (a - 1 - (a + 1) * c)
    b2 = a * (u - r)
    a0 = v + r
    a1 = -2 * (a - 1 + (a + 1) * c)
    a2 = v - r
  } else {
    const sign = type === 'lowpass' ? -1 : 1
    b0 = b2 = (1 + sign * c) / 2
    b1 = -2 * sign * b0
  }
  b0 /= a0
  b1 /= a0
  b2 /= a0
  a1 /= a0
  a2 /= a0
  let z1 = 0,
    z2 = 0
  return (x: number) => {
    const y = x * b0 + z1
    z1 = x * b1 - y * a1 + z2
    z2 = x * b2 - y * a2
    return y
  }
}

function envelope(rate: number, attackMs: number, releaseMs: number, initial = 0) {
  const attack = 1 - Math.exp(-1000 / (rate * attackMs))
  const release = 1 - Math.exp(-1000 / (rate * releaseMs))
  let level = initial
  return (input: number) => {
    level += (input - level) * (input > level ? attack : release)
    return level
  }
}

/** One identical mono signal chain for monitoring, playback and file export. */
export function createVoiceProcessor(rate: number, effects: Effects): (sample: number) => number {
  if (effects.bypass) return (sample) => sample
  const hp = effects.highpass > 0 && filter('highpass', rate, effects.highpass)
  const lp = effects.lowpass > 0 && effects.lowpass < rate / 2 && filter('lowpass', rate, effects.lowpass)
  // A narrow line-frequency comb protects speech between the harmonics.
  const hum = effects.hum === 50 || effects.hum === 60 ? effects.hum : 0
  const notches = hum ? [1, 2, 3].map((n) => filter('notch', rate, n * hum, 0, 22)) : null
  const bass = effects.bass && filter('lowshelf', rate, 120, effects.bass)
  const mid = effects.mid && filter('peak', rate, 320, effects.mid, 1.1)
  const presence = effects.presence && filter('peak', rate, 3000, effects.presence, 0.85)

  // Downward expansion attenuates background noise between words. The soft
  // knee and slow closing time protect quiet consonants and trailing breaths.
  const noise = clamp(effects.noise / 100, 0, 1)
  const threshold = 10 ** ((-58 + noise * 26) / 20)
  const floor = 10 ** (-noise * 1.8)
  const detect = envelope(rate, 0.3, 42)
  const gate = envelope(rate, 1, 105, 1)

  const deess = clamp(effects.deess / 100, 0, 1)
  const sibilance = filter('highpass', rate, 5300)
  const total = envelope(rate, 1, 35)
  const treble = envelope(rate, 1, 35)
  const reduction = envelope(rate, 1, 48)
  const lowAmount = 1 - Math.exp((-2 * Math.PI * 3900) / rate)
  let low = 0

  const compression = clamp(effects.compression / 100, 0, 1)
  const detector = envelope(rate, 2, 130)
  const slope = 1 / (1 + compression * 4) - 1
  const volume = 10 ** ((clamp(effects.gain, -60, 36) + compression * 5) / 20)
  const release = Math.exp(-1 / (0.06 * rate))
  let peak = 0
  return (sample) => {
    let x = hp ? hp(sample) : sample
    if (lp) x = lp(x)
    if (notches) x = notches[2](notches[1](notches[0](x)))
    if (noise) {
      const knee = clamp(detect(Math.abs(x)) / threshold - 0.5, 0, 1)
      x *= gate(floor + (1 - floor) * knee * knee * (3 - 2 * knee))
    }
    if (bass) x = bass(x)
    if (mid) x = mid(x)
    if (presence) x = presence(x)
    if (deess) {
      const ratio = treble(Math.abs(sibilance(x))) / (total(Math.abs(x)) + 0.005)
      low += (x - low) * lowAmount
      x -= (x - low) * reduction(clamp((ratio - 0.24) * 1.6, 0, 1)) * deess
    }
    if (compression) {
      const level = detector(Math.abs(x))
      if (level > 0.1) x *= (level * 10) ** slope
    }
    x *= volume
    // Instantaneous sample-peak limiter. No lookahead latency or tail padding.
    peak = Math.max(peak * release, Math.abs(x))
    return peak > 0.96 ? (x * 0.96) / peak : x
  }
}
