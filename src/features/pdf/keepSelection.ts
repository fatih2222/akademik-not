/**
 * Swap a page's text layer without dropping a selection the user (or a test) made in it.
 *
 * A page re-renders its text layer when its scale settles (the reader's toolbar or a notice changes the stage
 * size), when OCR finishes or after a zoom. `replaceChildren` removes the selected spans, so the selection
 * collapsed and the "Seçim" toolbar vanished; on slow devices that re-render lands well after the selection.
 * The new layer holds the same text in the same order (same words, one text node per span), so the selection is
 * mapped across by text-node index and offset. If the text differs, the selection is left alone.
 */
function textNodes(root: Node): Text[] {
  const out: Text[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text)
  return out
}

function point(nodes: Text[], container: Node, offset: number): { i: number; o: number } | null {
  const i = nodes.indexOf(container as Text)
  if (i >= 0) return { i, o: offset }
  // An element boundary (e.g. selectNodeContents on a span): use the first text inside it, or its end.
  if (container.nodeType === Node.ELEMENT_NODE) {
    const child = container.childNodes[offset] ?? null
    if (child) {
      const first = child.nodeType === Node.TEXT_NODE ? (child as Text) : (textNodes(child)[0] ?? null)
      const j = first ? nodes.indexOf(first) : -1
      if (j >= 0) return { i: j, o: 0 }
    }
    const inside = textNodes(container)
    const last = inside.length > 0 ? inside[inside.length - 1] : null
    const k = last ? nodes.indexOf(last) : -1
    if (k >= 0) return { i: k, o: last!.length }
  }
  return null
}

export function replaceKeepingSelection(host: HTMLElement, next: HTMLElement): void {
  const sel = window.getSelection()
  const range = sel && sel.rangeCount > 0 && !sel.isCollapsed ? sel.getRangeAt(0) : null
  if (!range || !host.contains(range.startContainer) || !host.contains(range.endContainer)) {
    host.replaceChildren(next)
    return
  }
  const oldNodes = textNodes(host)
  const start = point(oldNodes, range.startContainer, range.startOffset)
  const end = point(oldNodes, range.endContainer, range.endOffset)
  const oldText = oldNodes.map((n) => n.data)
  host.replaceChildren(next)
  if (!start || !end) return
  const newNodes = textNodes(next)
  if (newNodes.length !== oldText.length || newNodes.some((n, i) => n.data !== oldText[i])) return
  const r = document.createRange()
  r.setStart(newNodes[start.i], Math.min(start.o, newNodes[start.i].length))
  r.setEnd(newNodes[end.i], Math.min(end.o, newNodes[end.i].length))
  sel!.removeAllRanges()
  sel!.addRange(r)
}
