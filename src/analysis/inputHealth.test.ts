import { describe, expect, it } from 'vitest'
import { inputHealth, noSignal } from './inputHealth'

describe('microphone health', () => {
  it('distinguishes an absent signal, a quiet microphone and a muted stream', () => {
    const report = inputHealth(0)
    expect(report(1800, 0, false)).toBe('')
    expect(report(2100, 0, false)).toBe(noSignal)
    expect(report(3700, 0.0003, false)).toContain('입력이 작습니다')
    expect(report(3800, 0.2, true)).toContain('차단')
    expect(report(3900, 0.2, false)).toBe('')
  })

  it('clears the warning when the signal returns and tracks clipping', () => {
    const report = inputHealth(500)
    expect(report(3000, 0, false)).toBe(noSignal)
    expect(report(3050, 0.05, false)).toBe('')
    expect(report(3700, 1, false)).toContain('입력 과다')
    expect(report(6500, 0.2, false)).toBe('')
  })
})
