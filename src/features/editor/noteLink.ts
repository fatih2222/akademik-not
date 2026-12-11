import { liveQuery } from 'dexie'
import { mergeAttributes, Node } from '@tiptap/react'
import { db } from '../../data/db'

/** Plain-text form of a note link (search / plainText): `[[label]]`. */
export function noteLinkText(label: string): string {
  return `[[${label}]]`
}

export interface NoteLinkOptions {
  /** Called on a plain left click; receives the target note id. */
  onNavigate: (noteId: string) => void
  /** CSS class of the chip, and the extra class for a missing/trashed target. */
  className: string
  missingClassName: string
}

/**
 * Inline link to another note: `{ type:'noteLink', attrs:{ noteId, label } }`. Rendered as a chip
 * (`<a href="/notes/<id>">`); the node view watches the target so a deleted/trashed note shows muted
 * and struck through. Plain text form is `[[label]]`.
 */
export const NoteLink = Node.create<NoteLinkOptions>({
  name: 'noteLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { onNavigate: () => undefined, className: 'note-link', missingClassName: 'note-link-missing' }
  },

  addAttributes() {
    return {
      noteId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-note-id') ?? '',
        renderHTML: (a) => ({ 'data-note-id': String(a.noteId ?? '') }),
      },
      label: {
        default: '',
        parseHTML: (el) => el.textContent ?? '',
        renderHTML: () => ({}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'a[data-type="note-link"]', priority: 100 }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'a',
      mergeAttributes({ 'data-type': 'note-link', href: `/notes/${node.attrs.noteId}`, class: this.options.className }, HTMLAttributes),
      String(node.attrs.label ?? ''),
    ]
  },

  renderText({ node }) {
    return noteLinkText(String(node.attrs.label ?? ''))
  },

  addNodeView() {
    const { onNavigate, className, missingClassName } = this.options
    return ({ node }) => {
      const noteId = String(node.attrs.noteId ?? '')
      const dom = document.createElement('a')
      dom.setAttribute('data-type', 'note-link')
      dom.setAttribute('data-note-id', noteId)
      dom.setAttribute('href', `/notes/${noteId}`)
      dom.className = className
      dom.textContent = String(node.attrs.label ?? '')
      dom.addEventListener('click', (e) => {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        onNavigate(noteId)
      })
      const sub = noteId
        ? liveQuery(() => db.notes.get(noteId)).subscribe({
            next: (n) => {
              const missing = !n || !!n.deletedAt
              dom.classList.toggle(missingClassName, missing)
              dom.title = missing ? 'Bu not silinmiş' : ''
            },
            error: () => undefined,
          })
        : null
      return {
        dom,
        // Atom: label is only ever replaced by re-creating the node.
        update: (updated) => updated.type.name === 'noteLink' && updated.attrs.noteId === noteId && updated.attrs.label === node.attrs.label,
        destroy: () => sub?.unsubscribe(),
      }
    }
  },
})
