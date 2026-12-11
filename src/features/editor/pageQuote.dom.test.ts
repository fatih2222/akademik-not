// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { generateHTML, generateJSON } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { PageQuote } from './pageQuote'

const extensions = [StarterKit, PageQuote]

const doc = {
  type: 'doc',
  content: [
    { type: 'pageQuote', attrs: { page: 42 }, content: [{ type: 'text', text: 'Bilgi güçtür.' }] },
    { type: 'pageQuote', attrs: { page: null }, content: [{ type: 'text', text: 'Sayfasız' }] },
  ],
}

describe('PageQuote HTML round trip', () => {
  it('keeps the page attribute in JSON via an HTML round trip', () => {
    const html = generateHTML(doc, extensions)
    expect(html).toContain('data-type="page-quote"')
    expect(html).toContain('data-page="42"')
    const json = generateJSON(html, extensions) as typeof doc
    expect(json.content[0]).toMatchObject({ type: 'pageQuote', attrs: { page: 42 } })
    expect(json.content[1]).toMatchObject({ type: 'pageQuote', attrs: { page: null } })
  })
})
