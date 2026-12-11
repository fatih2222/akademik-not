import { describe, expect, it } from 'vitest'
import { extractLinkedNoteIds } from './noteLinks'

const link = (noteId: string) => ({ type: 'noteLink', attrs: { noteId, label: 'x' } })

describe('extractLinkedNoteIds', () => {
  it('returns [] for empty / malformed content', () => {
    expect(extractLinkedNoteIds(null)).toEqual([])
    expect(extractLinkedNoteIds({ type: 'plain', text: '[[a]]' })).toEqual([])
    expect(extractLinkedNoteIds('str')).toEqual([])
    expect(extractLinkedNoteIds({ type: 'doc', content: [{ type: 'paragraph' }] })).toEqual([])
  })

  it('finds links in document order, deduplicated', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [link('a'), { type: 'text', text: 'hi' }, link('b')] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [link('c'), link('a')] }] }] },
      ],
    }
    expect(extractLinkedNoteIds(doc)).toEqual(['a', 'b', 'c'])
  })

  it('ignores links without a usable id', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'noteLink', attrs: {} }, link('')] }] }
    expect(extractLinkedNoteIds(doc)).toEqual([])
  })
})
