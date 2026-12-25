import { describe, expect, it } from 'vitest'
import { generateText } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { PageQuote, pageQuoteText, parsePageNumber } from './pageQuote'

const extensions = [StarterKit, PageQuote]

const doc = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Giriş' }] },
    { type: 'pageQuote', attrs: { page: 42 }, content: [{ type: 'text', text: 'Bilgi güçtür.' }] },
    { type: 'pageQuote', attrs: { page: null }, content: [{ type: 'text', text: 'Sayfasız' }] },
  ],
}

describe('pageQuoteText', () => {
  it('formats with and without a page', () => {
    expect(pageQuoteText('Merhaba', 42)).toBe('“Merhaba” (s. 42)')
    expect(pageQuoteText('  Merhaba ', null)).toBe('“Merhaba”')
    expect(pageQuoteText('   ', 3)).toBe('')
  })
})

describe('parsePageNumber', () => {
  it('accepts positive integers only', () => {
    expect(parsePageNumber(' 42 ')).toBe(42)
    expect(parsePageNumber('0')).toBeNull()
    expect(parsePageNumber('4a')).toBeNull()
    expect(parsePageNumber('')).toBeNull()
    expect(parsePageNumber('-3')).toBeNull()
  })
})

describe('PageQuote node', () => {
  it('serializes to plain text as “…” (s. N) and keeps line breaks apart', () => {
    const text = generateText(doc, extensions, { blockSeparator: '\n' })
    expect(text).toBe('Giriş\n“Bilgi güçtür.” (s. 42)\n“Sayfasız”')
    const multiline = {
      type: 'doc',
      content: [
        {
          type: 'pageQuote',
          attrs: { page: 3 },
          content: [{ type: 'text', text: 'birinci dize' }, { type: 'hardBreak' }, { type: 'text', text: 'ikinci dize' }],
        },
      ],
    }
    expect(generateText(multiline, extensions, { blockSeparator: '\n' })).toBe('“birinci dize\nikinci dize” (s. 3)')
  })
})
