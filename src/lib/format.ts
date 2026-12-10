export function formatPages(start?: number, end?: number): string {
  if (start == null && end == null) return ''
  if (start != null && end != null && end !== start) return `s. ${start}–${end}`
  return `s. ${start ?? end}`
}

export function snippet(text: string, max = 180): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

export function parseList(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Parses a positive integer from an input string; empty/invalid => undefined. */
export function parsePositiveInt(value: string): number | undefined {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n > 0 ? n : undefined
}
