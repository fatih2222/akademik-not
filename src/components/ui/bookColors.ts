/** Curated deep "cloth binding" colors for generated book covers (all work with light text). */
export const COVER_COLORS = [
  '#2f5d62', // library green
  '#7a2e2a', // oxblood
  '#334a6e', // navy
  '#5b3f6b', // plum
  '#8a5a1f', // brass-brown
  '#3f5f3a', // forest
  '#5a4636', // umber
  '#2e4f5e', // petrol
  '#7b3b52', // wine
  '#46463f', // graphite
] as const

/** Deterministic color for a title so a source always keeps the same cover. */
export function coverColorFor(seed: string): string {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return COVER_COLORS[h % COVER_COLORS.length]
}

/** True when text on this background should be dark. */
export function isLightColor(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return false
  const n = parseInt(m[1], 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62
}
