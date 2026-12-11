import { describe, expect, it } from 'vitest'
import { backlinkSnippet, findLinkLabel, linkLabel, matchNoteLink, rankLinkCandidates, type LinkCandidate } from './noteLinkSuggest'

const n = (id: string, title: string, plainText = '', updatedAt = 1): LinkCandidate => ({ id, title, plainText, updatedAt })

describe('matchNoteLink', () => {
  it('detects an open [[ and its query', () => {
    expect(matchNoteLink('bak [[Hege')).toEqual({ query: 'Hege', length: 6 })
    expect(matchNoteLink('[[')).toEqual({ query: '', length: 2 })
  })
  it('rejects closed or absent brackets', () => {
    expect(matchNoteLink('bak [[a]] ve')).toBeNull()
    expect(matchNoteLink('tek [ parantez')).toBeNull()
  })
})

describe('rankLinkCandidates', () => {
  const notes = [
    n('1', 'Işık ve gölge', 'optik', 1),
    n('2', 'Şiir üzerine', 'edebiyat', 3),
    n('3', 'Notlar', 'siir kitabı özeti', 2),
    n('4', 'Self', '', 9),
  ]
  it('is Turkish-insensitive and ranks title matches before body matches', () => {
    expect(rankLinkCandidates('siir', notes).map((x) => x.id)).toEqual(['2', '3'])
    expect(rankLinkCandidates('isik', notes).map((x) => x.id)).toEqual(['1'])
  })
  it('lists recent notes for an empty query and excludes the current note', () => {
    expect(rankLinkCandidates('', notes, 8, '4').map((x) => x.id)).toEqual(['2', '3', '1'])
  })
  it('supports fuzzy subsequence on titles', () => {
    expect(rankLinkCandidates('ggn', [n('a', 'gölge güneş')]).map((x) => x.id)).toEqual(['a'])
  })
})

describe('linkLabel', () => {
  it('falls back for untitled notes', () => {
    expect(linkLabel('  ')).toBe('Başlıksız not')
    expect(linkLabel(' A ')).toBe('A')
  })
})

describe('backlink helpers', () => {
  it('finds the label of a link inside nested content', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'noteLink', attrs: { noteId: 'x', label: 'Hegel' } }] }] }
    expect(findLinkLabel(doc, 'x')).toBe('Hegel')
    expect(findLinkLabel(doc, 'y')).toBeNull()
  })
  it('centres the snippet on the link', () => {
    const text = `${'a '.repeat(100)}[[Hegel]] ${'b '.repeat(100)}`
    const s = backlinkSnippet(text, 'Hegel', 60)
    expect(s).toContain('[[Hegel]]')
    expect(s.length).toBeLessThanOrEqual(64)
    expect(backlinkSnippet('kısa', 'x')).toBe('kısa')
  })
})
