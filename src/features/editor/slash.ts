/** Pure helpers for the "/" command menu. */

export interface SlashItemDef {
  id: string
  label: string
  /** Extra words that also match (folded). */
  keywords: string[]
}

export const SLASH_ITEMS: SlashItemDef[] = [
  { id: 'h1', label: 'Başlık 1', keywords: ['baslik', 'h1', 'heading'] },
  { id: 'h2', label: 'Başlık 2', keywords: ['baslik', 'h2', 'heading'] },
  { id: 'h3', label: 'Başlık 3', keywords: ['baslik', 'h3', 'heading'] },
  { id: 'bullet', label: 'Liste', keywords: ['madde', 'isaretli', 'bullet', 'list'] },
  { id: 'ordered', label: 'Numaralı liste', keywords: ['numarali', 'sirali', 'ordered'] },
  { id: 'task', label: 'Yapılacaklar', keywords: ['gorev', 'todo', 'checkbox', 'kontrol'] },
  { id: 'quote', label: 'Alıntı', keywords: ['alinti', 'quote', 'blockquote'] },
  { id: 'page', label: 'Sayfa', keywords: ['sayfa', 'alt sayfa', 'alt', 'page', 'subpage'] },
  { id: 'pageQuote', label: 'Sayfa alıntısı', keywords: ['sayfa', 'alinti', 'kaynak', 'page'] },
  { id: 'code', label: 'Kod', keywords: ['kod', 'code', 'blok'] },
  { id: 'table', label: 'Tablo', keywords: ['tablo', 'table'] },
  { id: 'table2', label: 'Tablo (2 sütun)', keywords: ['tablo', 'table', 'sutun', 'iki'] },
  { id: 'drawing', label: 'Çizim', keywords: ['cizim', 'el yazisi', 'kalem', 'draw', 'pen', 'handwriting', 'sketch'] },
  { id: 'divider', label: 'Ayırıcı', keywords: ['ayirici', 'cizgi', 'yatay', 'divider', 'hr'] },
]

export function foldForMenu(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
}

/**
 * Detect a slash command being typed at the end of `textBefore` (the text of the current
 * textblock up to the cursor). The slash must start the block or follow whitespace.
 * `length` is the number of characters to delete (slash + query).
 */
export function matchSlash(textBefore: string): { query: string; length: number } | null {
  const m = /(?:^|\s)\/([\p{L}\p{N}]{0,20})$/u.exec(textBefore)
  if (!m) return null
  return { query: m[1], length: m[1].length + 1 }
}

/** Items matching the query (label prefix first, then label/keyword substring). */
export function filterSlashItems<T extends SlashItemDef>(items: readonly T[], query: string): T[] {
  const q = foldForMenu(query.trim())
  if (!q) return [...items]
  const scored: { item: T; score: number; order: number }[] = []
  items.forEach((item, order) => {
    const label = foldForMenu(item.label)
    let score = -1
    if (label.startsWith(q)) score = 0
    else if (label.split(' ').some((w) => w.startsWith(q))) score = 1
    else if (label.includes(q)) score = 2
    else if (item.keywords.some((k) => foldForMenu(k).startsWith(q))) score = 3
    else if (item.keywords.some((k) => foldForMenu(k).includes(q))) score = 4
    if (score >= 0) scored.push({ item, score, order })
  })
  return scored.sort((a, b) => a.score - b.score || a.order - b.order).map((s) => s.item)
}
