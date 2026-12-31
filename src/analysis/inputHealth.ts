export const noSignal = '입력 신호가 없습니다. 기기와 시스템의 마이크 음소거를 확인하세요.'

/** Only digital zero indicates a complete absence of input. Quiet rooms still produce nonzero samples. */
export function inputHealth(start: number) {
  let lastSignal = start
  let lastStrong = start
  let overloadUntil = 0

  return (now: number, peak: number, muted: boolean) => {
    if (muted) return '마이크 신호가 차단됐습니다. 음소거와 입력 장치를 확인하세요.'
    if (peak >= 0.999) overloadUntil = now + 2500
    if (peak > 0) lastSignal = now
    if (peak > 0.008) lastStrong = now

    if (now - lastSignal > 2000) return noSignal
    if (now < overloadUntil) return '입력 과다 · 마이크 볼륨을 줄이세요'
    if (now - lastStrong > 3500) return '입력이 작습니다. 말할 때도 작다면 입력 음량을 높여 주세요.'
    return ''
  }
}
