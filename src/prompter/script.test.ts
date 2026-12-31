import { describe, expect, it } from 'vitest'
import { captions, remapCues, splitScript } from './script'

describe('prompter script', () => {
  it('keeps decimals and closing quotes, drops blank rows', () => {
    expect(splitScript('  “안녕!”  다음 문장.\r\n\n3.5초 후에\r다시…  시작')).toEqual([
      '“안녕!”',
      '다음 문장.',
      '3.5초 후에',
      '다시…',
      '시작',
    ])
    expect(splitScript('   \n')).toEqual([])
  })

  it('keeps cue references to matching lines, including duplicates', () => {
    expect(
      remapCues(
        ['A', 'B', 'A'],
        ['B', 'A', 'C'],
        [
          { line: 0, start: 1, end: 2 },
          { line: 1, start: 2, end: 3 },
          { line: 2, start: 4, end: 5 },
        ],
      ),
    ).toEqual([
      { line: 1, start: 1, end: 2 },
      { line: 0, start: 2, end: 3 },
    ])
  })

  it('sorts subtitles, rounds across boundaries, escapes markup and skips invalid ranges', () => {
    const lines = ['가 < 나', '마지막']
    const cues = [
      { line: 1, start: 3599.9999, end: 3601.123 },
      { line: 0, start: 4, end: 4 },
      { line: 9, start: 3, end: 5 },
      { line: 0, start: 0, end: 1.1234 },
    ]
    expect(captions(lines, cues, 'srt')).toBe(
      '1\n00:00:00,000 --> 00:00:01,123\n가 &lt; 나\n\n2\n01:00:00,000 --> 01:00:01,123\n마지막\n',
    )
    expect(captions(lines, cues, 'vtt')).toBe(
      'WEBVTT\n\n00:00:00.000 --> 00:00:01.123\n가 &lt; 나\n\n01:00:00.000 --> 01:00:01.123\n마지막\n',
    )
  })
})
