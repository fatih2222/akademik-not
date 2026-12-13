import { liveQuery } from 'dexie'
import { mergeAttributes, Node } from '@tiptap/react'
import { db } from '../../data/db'
import { pageLabel } from '../../data/pages'

/** Label shown for a row whose page was deleted. */
export const MISSING_SUBPAGE_LABEL = 'Silinmiş sayfa'

/**
 * Ids of every `subpage` row in an editor document, in document order, without duplicates.
 * Tolerates any value (null, legacy `{type:'plain'}`, malformed trees).
 */
export function extractSubpageRowIds(content: unknown): string[] {
  const found = new Set<string>()
  const stack: unknown[] = [content]
  while (stack.length) {
    const node = stack.pop()
    if (!node || typeof node !== 'object') continue
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i])
      continue
    }
    const n = node as { type?: unknown; attrs?: unknown; content?: unknown }
    if (n.type === 'subpage' && n.attrs && typeof n.attrs === 'object') {
      const id = (n.attrs as { noteId?: unknown }).noteId
      if (typeof id === 'string' && id) found.add(id)
    }
    if (n.content) stack.push(n.content)
  }
  return [...found]
}

/** Children that have no row in the body (these still need to be listed under the note). */
export function childrenWithoutRow<T extends { id: string }>(children: readonly T[], rowIds: Iterable<string>): T[] {
  const rows = new Set(rowIds)
  return children.filter((c) => !rows.has(c.id))
}

export interface SubpageOptions {
  /** Called when a row is tapped; receives the child note id. */
  onOpen: (noteId: string) => void
  className: string
  missingClassName: string
  iconClassName: string
  labelClassName: string
}

const ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>' +
  '<path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>'

/**
 * "Alt sayfa" row: `{ type:'subpage', attrs:{ noteId } }`, an atom block drawn like a Notion page row
 * (icon + the child's live title). Tapping opens the child; deleting the row never deletes the note.
 */
export const Subpage = Node.create<SubpageOptions>({
  name: 'subpage',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return { onOpen: () => undefined, className: 'subpage', missingClassName: 'subpage-missing', iconClassName: '', labelClassName: '' }
  },

  addAttributes() {
    return {
      noteId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-note-id') ?? '',
        renderHTML: (a) => ({ 'data-note-id': String(a.noteId ?? '') }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="subpage"]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-type': 'subpage', class: this.options.className }, HTMLAttributes), String(node.attrs.noteId ?? '')]
  },

  // Plain text stays empty on purpose: the child's title is not part of the parent's text.
  renderText() {
    return ''
  },

  addNodeView() {
    const { onOpen, className, missingClassName, iconClassName, labelClassName } = this.options
    return ({ node }) => {
      const noteId = String(node.attrs.noteId ?? '')
      const dom = document.createElement('div')
      dom.setAttribute('data-type', 'subpage')
      dom.setAttribute('data-note-id', noteId)
      dom.setAttribute('role', 'link')
      dom.setAttribute('tabindex', '-1')
      dom.contentEditable = 'false'
      dom.className = className
      const icon = document.createElement('span')
      icon.className = iconClassName
      icon.innerHTML = ICON_SVG
      const label = document.createElement('span')
      label.className = labelClassName
      label.textContent = '…'
      dom.append(icon, label)
      dom.addEventListener('click', (e) => {
        if (e.button !== 0 || !noteId) return
        e.preventDefault()
        onOpen(noteId)
      })
      const sub = noteId
        ? liveQuery(() => db.notes.get(noteId)).subscribe({
            next: (n) => {
              const missing = !n || !!n.deletedAt
              dom.classList.toggle(missingClassName, missing)
              label.textContent = missing ? MISSING_SUBPAGE_LABEL : pageLabel(n)
              dom.title = missing ? 'Bu sayfa silinmiş' : ''
            },
            error: () => undefined,
          })
        : null
      return {
        dom,
        update: (updated) => updated.type.name === 'subpage' && updated.attrs.noteId === noteId,
        // A tap on the row is handled above; ProseMirror must not also move the selection into it.
        stopEvent: (event) => event.type === 'click',
        destroy: () => sub?.unsubscribe(),
      }
    }
  },
})
