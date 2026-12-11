import { describe, expect, it } from 'vitest'
import { BUILTIN_TEMPLATES, docToPlainText, isTemplatesPageTitle } from './templates'

describe('page templates', () => {
  const now = new Date(2026, 11, 11) // Friday

  it('every built-in template builds a doc with text', () => {
    for (const t of BUILTIN_TEMPLATES) {
      const d = t.doc(now) as { type: string; content: unknown[] }
      expect(d.type).toBe('doc')
      expect(d.content.length).toBeGreaterThan(0)
      expect(docToPlainText(d).trim().length).toBeGreaterThan(0)
    }
  })

  it('dated titles use Turkish dates; the week starts on Monday', () => {
    expect(BUILTIN_TEMPLATES.find((t) => t.id === 'lecture')!.title(now)).toBe('Ders — 11 Aralık 2026')
    expect(BUILTIN_TEMPLATES.find((t) => t.id === 'weekly-reading')!.title(now)).toBe('Okuma planı — 7 Aralık haftası')
  })

  it('docToPlainText separates blocks and keeps list/task text', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Başlık' }] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'madde' }] }] }] },
        { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'iş' }] }] }] },
      ],
    }
    expect(docToPlainText(doc)).toBe('Başlık\nmadde\niş')
    expect(docToPlainText(null)).toBe('')
  })

  it('recognises the templates page title in any case', () => {
    expect(isTemplatesPageTitle('  ŞABLONLAR ')).toBe(true)
    expect(isTemplatesPageTitle('Şablon')).toBe(false)
  })
})
