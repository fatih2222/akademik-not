import { describe, expect, it } from 'vitest'
import { renderHtml, renderNotesHtml } from './html'
import { renderMarkdown } from './markdown'
import { buildDocument, contentToBlocks, type NoteLike } from './model'

const para = (...content: unknown[]) => ({ type: 'paragraph', content })
const text = (t: string) => ({ type: 'text', text: t })
const row = (noteId: string) => ({ type: 'subpage', attrs: { noteId } })
const docOf = (...content: unknown[]) => ({ type: 'doc', content })

const mk = (id: string, title: string, extra: Partial<NoteLike> = {}): NoteLike => ({
  id,
  title,
  kind: 'thought',
  content: docOf(para(text(`${title} metni`))),
  plainText: `${title} metni`,
  createdAt: 1000 + Number(id.replace(/\D/g, '') || 0),
  tags: [],
  ...extra,
})

const OPTS = { style: 'apa' as const, grouping: 'source' as const, includePages: true, includeTags: true }
const content = docOf(para(text('Giriş')), row('c1'), row('gone'))

describe('subpage rows in export', () => {
  it('print as the child title or a deleted marker', () => {
    const blocks = contentToBlocks(content, { includePages: true, linkTitles: new Map([['c1', 'Alt konu']]) })
    expect(blocks).toHaveLength(3)
    expect(blocks[1]).toEqual({ type: 'paragraph', runs: [{ text: 'Alt konu', noteLink: 'c1', row: true }] })
    expect(blocks[2]).toMatchObject({ type: 'paragraph', runs: [{ text: '(silinmiş sayfa)', missing: true }] })
  })

  it('draws nothing without a title map', () => {
    expect(contentToBlocks(content, { includePages: true })).toHaveLength(1)
  })

  it('links inside the document, plain text in Markdown, plain title outside', () => {
    const input = {
      title: 'T',
      exportedAt: new Date(2026, 0, 1),
      sources: [],
      linkTitles: new Map([['c1', 'Alt konu']]),
    }
    const both = buildDocument({ ...input, looseNotes: [mk('n1', 'Ana', { content }), mk('c1', 'Alt konu', { parentId: 'n1' })] }, OPTS)
    expect(renderHtml(both)).toContain('<a class="nl" href="#n-c1">→ Alt konu</a>')
    const md = renderMarkdown(both)
    expect(md).toContain('Alt konu')
    expect(md).not.toContain('[[Alt konu]]')
    const only = buildDocument({ ...input, looseNotes: [mk('n1', 'Ana', { content })] }, OPTS)
    const page = renderNotesHtml([{ note: only.sections[0].notes[0], title: 'Ana' }], 'Ana')
    expect(page).toContain('Alt konu')
    expect(page).not.toContain('href="#n-c1"')
  })
})
