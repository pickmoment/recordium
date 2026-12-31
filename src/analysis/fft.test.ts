import { describe, it, expect } from 'vitest'
import { analyze, level } from './fft'
import { defaultEffects } from '../audio/effects'
describe('spectrum', () => {
  it('measures frequency and relative peak amplitude', () => {
    const tone = Float32Array.from(
      { length: 48000 },
      (_, i) => 0.5 * Math.sin((i * 2 * Math.PI * 1500) / 48000),
    )
    const { bins, peak } = analyze(tone, 0, { ...defaultEffects, bypass: true })
    expect(peak).toBeCloseTo(-6.02, 1)
    expect(level(bins, 1450, 1550)).toBeCloseTo(-6.02, 1)
    expect(level(bins, 200, 300)).toBeLessThan(-50)
  })
})
