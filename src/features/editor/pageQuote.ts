import { mergeAttributes, Node } from '@tiptap/react'

/** Plain-text form of a page quote: `“…” (s. 42)`. Used by search / plainText. */
export function pageQuoteText(text: string, page: number | null | undefined): string {
  const body = text.trim()
  if (!body) return ''
  return page ? `“${body}” (s. ${page})` : `“${body}”`
}

/** Parse a user-entered page number ("42", " 42 "); null for anything else. */
export function parsePageNumber(input: string): number | null {
  const t = input.trim()
  if (!/^\d{1,6}$/.test(t)) return null
  const n = Number(t)
  return n > 0 ? n : null
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    pageQuote: {
      /** Toggle the current block between paragraph and page quote. */
      togglePageQuote: (page?: number | null) => ReturnType
      /** Change the page number of the page quote around the cursor. */
      setPageQuotePage: (page: number | null) => ReturnType
    }
  }
}

/**
 * "Sayfa alıntısı": a quotation block with a page number. Rendered as a blockquote whose
 * `data-page` is shown as "— s. 42" by CSS; serialized as `{ type:'pageQuote', attrs:{ page } }`.
 */
export const PageQuote = Node.create({
  name: 'pageQuote',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      page: {
        default: null as number | null,
        parseHTML: (el) => parsePageNumber(el.getAttribute('data-page') ?? ''),
        renderHTML: (attrs) => (attrs.page ? { 'data-page': String(attrs.page) } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'blockquote[data-type="page-quote"]', priority: 100 }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['blockquote', mergeAttributes({ 'data-type': 'page-quote' }, HTMLAttributes), 0]
  },

  renderText({ node }) {
    return pageQuoteText(
      node.textBetween(0, node.content.size, '\n', (leaf) =>
        leaf.type.name === 'hardBreak' ? '\n' : leaf.type.name === 'noteLink' ? `[[${String(leaf.attrs.label ?? '')}]]` : '',
      ),
      node.attrs.page as number | null,
    )
  },

  addCommands() {
    return {
      togglePageQuote:
        (page = null) =>
        ({ commands }) =>
          commands.toggleNode(this.name, 'paragraph', { page }),
      setPageQuotePage:
        (page) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, { page }),
    }
  },

  addKeyboardShortcuts() {
    const toParagraph = () => {
      const { selection } = this.editor.state
      if (!selection.empty || selection.$from.parent.type.name !== this.name) return false
      return this.editor.commands.setNode('paragraph')
    }
    return {
      // Enter in an empty quote and Backspace at its start leave the quote.
      Enter: () => (this.editor.state.selection.$from.parent.content.size === 0 ? toParagraph() : false),
      Backspace: () => (this.editor.state.selection.$from.parentOffset === 0 ? toParagraph() : false),
    }
  },
})
