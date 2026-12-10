import { describe, expect, it } from 'vitest'
import { emptyDoc, plainTextToDoc, toEditorDoc } from './content'

describe('toEditorDoc', () => {
  it('converts legacy plain text to paragraphs', () => {
    const doc = toEditorDoc({ type: 'plain', text: 'a\n\nb' })
    expect(doc.content).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
      { type: 'paragraph' },
      { type: 'paragraph', content: [{ type: 'text', text: 'b' }] },
    ])
  })

  it('handles CRLF and empty plain text', () => {
    expect(plainTextToDoc('x\r\ny').content).toHaveLength(2)
    expect(toEditorDoc({ type: 'plain', text: '' })).toEqual(emptyDoc())
    expect(toEditorDoc({ type: 'plain' })).toEqual(emptyDoc())
  })

  it('passes real docs through', () => {
    const doc = { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 } }] }
    expect(toEditorDoc(doc)).toBe(doc)
  })

  it('returns an empty doc for invalid values', () => {
    for (const v of [null, undefined, 5, 'hi', [], {}, { type: 'doc' }, { type: 'doc', content: [] }]) {
      expect(toEditorDoc(v)).toEqual(emptyDoc())
    }
  })
})
