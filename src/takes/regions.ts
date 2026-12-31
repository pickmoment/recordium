import type { Range } from '../editor/edits'
import { rate } from '../projects/rate'

export interface TakeRegion extends Range {
  id: string
  active?: string
  gain?: number
}

export const sameRange = (a: Range, b: Range) =>
  Math.abs(a.start - b.start) < 1 / rate && Math.abs(a.end - b.end) < 1 / rate

// Retain independent takes when an edit moves the surrounding audio.
// A partially removed region cannot safely be used as an automatic replacement target.
export function moveRegions(
  regions: TakeRegion[] | undefined,
  span: Range,
  mode: 'same' | 'trim' | 'splice',
  map: (time: number, end?: boolean) => number,
) {
  return regions?.flatMap((region) => {
    const before = region.end <= span.start
    const after = region.start >= span.end
    const contained = region.start >= span.start && region.end <= span.end
    const surrounds = region.start <= span.start && region.end >= span.end
    if (mode === 'trim' && !contained) return []
    if (mode === 'splice' && !before && !after && (!surrounds || sameRange(span, region))) return []
    const start = map(region.start),
      end = map(region.end, true)
    if (end - start < 0.5 / rate) return []
    const changed = mode !== 'trim' && !before && !after
    return [{ ...region, start, end, ...(changed ? { active: undefined, gain: undefined } : {}) }]
  })
}
