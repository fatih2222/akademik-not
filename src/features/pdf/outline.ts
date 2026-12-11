/** PDF outline (bookmarks) helpers. */

export interface OutlineNode {
  title: string
  dest: unknown
  items: OutlineNode[]
}

export interface FlatOutlineItem {
  title: string
  dest: unknown
  depth: number
}

/** Minimal slice of PDFDocumentProxy needed to resolve destinations (testable with a fake). */
export interface DestResolver {
  getDestination(id: string): Promise<unknown[] | null>
  getPageIndex(ref: never): Promise<number>
}

export function flattenOutline(nodes: readonly OutlineNode[] | null | undefined, depth = 0): FlatOutlineItem[] {
  const out: FlatOutlineItem[] = []
  for (const n of nodes ?? []) {
    out.push({ title: n.title?.trim() || '(adsız)', dest: n.dest, depth })
    out.push(...flattenOutline(n.items, depth + 1))
  }
  return out
}

/** Resolve an outline destination to a 1-based page number (null when it cannot be resolved). */
export async function resolveDestPage(doc: DestResolver, dest: unknown): Promise<number | null> {
  try {
    let explicit: unknown = dest
    if (typeof dest === 'string') explicit = await doc.getDestination(dest)
    if (!Array.isArray(explicit) || explicit.length === 0) return null
    const target = explicit[0]
    if (typeof target === 'number') return target + 1
    if (target && typeof target === 'object') {
      const index = await doc.getPageIndex(target as never)
      return index + 1
    }
    return null
  } catch {
    return null
  }
}
