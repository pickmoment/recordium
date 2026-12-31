export type Hum = 0 | 50 | 60

// At 48 kHz the regular 4096-point meter cannot resolve 50 vs 60 Hz.
// Calibration uses a separate 32768-point Blackman spectrum (~1.46 Hz/bin).
export function detectHum(spectrum: Float32Array, binHz: number): Hum {
  if (!(binHz > 0 && binHz <= 2) || spectrum.length * binHz < 200) return 0

  function prominence(hz: number) {
    let peak = Math.round(hz / binHz)
    if (spectrum[peak - 1] > spectrum[peak]) peak--
    else if (spectrum[peak + 1] > spectrum[peak]) peak++
    const top = spectrum[peak]
    if (!Number.isFinite(top) || top < -81) return 0
    // Interpolate the peak in dB to avoid confusing a nearby fan tone with hum.
    const left = Math.max(-160, spectrum[peak - 1])
    const right = Math.max(-160, spectrum[peak + 1])
    const curvature = 2 * top - left - right
    if (!(curvature > 0)) return 0
    const offset = (0.5 * (right - left)) / curvature
    if (Math.abs((peak + offset) * binHz - hz) > 0.9) return 0
    let shoulder = -120
    for (let i = Math.ceil(5 / binHz); i <= Math.ceil(9 / binHz); i++) {
      shoulder = Math.max(shoulder, spectrum[peak - i], spectrum[peak + i])
    }
    return top - shoulder
  }

  function matches(hz: number) {
    const first = prominence(hz)
    if (first >= 17) return true
    const second = prominence(2 * hz)
    const third = prominence(3 * hz)
    return [first, second, third].filter((level) => level >= 12).length >= 2
  }
  const fifty = matches(50),
    sixty = matches(60)
  if (fifty === sixty) return 0
  return fifty ? 50 : 60
}
