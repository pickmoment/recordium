export type Cue = { line: number; start: number; end: number }

/** At 1×, use 300 characters per minute with a minimum dwell for short phrases. */
export function readingTimeMs(line: string) {
  return Math.max(1200, line.length * 200)
}

/** Line IDs are zero-based indexes into this array, not editor line numbers. */
export function splitScript(text: string): string[] {
  return text
    .replace(/([.!?。！？…]+[”’"')」』]*)[ \t]+/gu, '$1\n')
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

/** Match repeated sentences in occurrence order when a script is rearranged. */
export function remapCues(before: string[], after: string[], cues: Cue[]): Cue[] {
  const positions = new Map<string, number[]>()
  after.forEach((text, i) => {
    if (!positions.has(text)) positions.set(text, [])
    positions.get(text)!.push(i)
  })
  const order = before.map((text) => positions.get(text)?.shift())
  return cues.flatMap((cue) => {
    const line = order[cue.line]
    return line === undefined ? [] : [{ ...cue, line }]
  })
}

export type CaptionFormat = 'vtt' | 'srt'

function timestamp(seconds: number, format: CaptionFormat) {
  const ms = Math.round(seconds * 1000)
  const time = [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
  return time + (format === 'vtt' ? '.' : ',') + String(ms % 1000).padStart(3, '0')
}

export function captions(lines: string[], cues: Cue[], format: CaptionFormat): string {
  const entries = cues
    .filter(
      (cue) =>
        lines[cue.line] &&
        cue.start >= 0 &&
        Number.isFinite(cue.end) &&
        Math.round(cue.end * 1000) > Math.round(cue.start * 1000),
    )
    .sort((a, b) => a.start - b.start)
    .map(({ line, start, end }, index) => {
      const label = format === 'srt' ? `${index + 1}\n` : ''
      const body = lines[line]!.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      return label + timestamp(start, format) + ' --> ' + timestamp(end, format) + '\n' + body
    })
  return (format === 'vtt' ? 'WEBVTT\n\n' : '') + entries.join('\n\n') + '\n'
}

export function saveCaptions(lines: string[], cues: Cue[], format: CaptionFormat) {
  const type = (format === 'srt' ? 'application/x-subrip' : 'text/vtt') + ';charset=utf-8'
  const url = URL.createObjectURL(new Blob([captions(lines, cues, format)], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = `Recordium.${format}`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
