/** A run of text inside the text layer, positioned in the concatenated page text. */
export interface TextSegment {
  /** Opaque handle (a DOM Text node in the browser). */
  node: unknown
  start: number
  end: number
}

export interface Located {
  node: unknown
  offset: number
}

/**
 * Locate a character offset of the concatenated text inside the segments.
 * `preferEnd` makes an offset on a segment boundary resolve to the end of the earlier segment
 * (used for range ends), otherwise to the start of the later one.
 */
export function locateOffset(segments: readonly TextSegment[], offset: number, preferEnd = false): Located | null {
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]
    const inside = preferEnd ? offset > s.start && offset <= s.end : offset >= s.start && offset < s.end
    if (inside) return { node: s.node, offset: offset - s.start }
  }
  return null
}
