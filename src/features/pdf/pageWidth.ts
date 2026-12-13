/** Page-size helpers for Kaydırma. */
/** Width most pages share: the widest page, ignoring rare fold-outs over 1.5x the median. */
export function typicalPageWidth(sizes: readonly { w: number }[]): number | undefined {
  const ws = sizes.map((s) => s.w).filter((w) => w > 0).sort((a, b) => a - b)
  if (ws.length === 0) return undefined
  const median = ws[Math.floor(ws.length / 2)]
  return Math.max(...ws.filter((w) => w <= median * 1.5))
}
