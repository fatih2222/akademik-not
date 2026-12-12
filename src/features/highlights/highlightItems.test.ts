import { describe, expect, it } from 'vitest'
import {
  filterHighlights,
  groupByPage,
  highlightsToMarkdown,
  presentColors,
  remarkOf,
  toHighlightItem,
  type HighlightItem,
} from './highlightItems'

const item = (o: Partial<HighlightItem> & { id: string }): HighlightItem => ({
  page: 1, color: '#ffe066', quote: 'q', remark: '', createdAt: 0, y: 0, x: 0, ...o,
})

describe('remarkOf', () => {
  it('is empty when the note is only the quote', () => {
    expect(remarkOf('Merhaba dünya', 'Merhaba dünya')).toBe('')
  })
  it('returns the text after the quote', () => {
    expect(remarkOf('Merhaba\n\nÖnemli nokta', 'Merhaba')).toBe('Önemli nokta')
  })
})

describe('toHighlightItem', () => {
  it('returns null without an anchor and strips rects', () => {
    expect(toHighlightItem({ id: 'a', plainText: '', title: '', createdAt: 1 })).toBeNull()
    const it = toHighlightItem({
      id: 'a', plainText: 'x\n\nnot', title: 'x', createdAt: 1,
      pdfAnchor: { page: 3, rects: [{ x: 0.2, y: 0.5, w: 1, h: 1 }], selectedText: 'x', color: '#fff' },
    })
    expect(it).toMatchObject({ page: 3, quote: 'x', remark: 'not', y: 0.5 })
  })
})

describe('groupByPage', () => {
  it('orders by page then position and groups', () => {
    const g = groupByPage([
      item({ id: 'c', page: 2 }),
      item({ id: 'b', page: 1, y: 0.6 }),
      item({ id: 'a', page: 1, y: 0.1 }),
    ])
    expect(g.map((x) => [x.page, x.items.map((i) => i.id)])).toEqual([[1, ['a', 'b']], [2, ['c']]])
  })
})

describe('filterHighlights / presentColors', () => {
  const items = [
    item({ id: '1', color: '#ffe066', quote: 'Işık ve gölge' }),
    item({ id: '2', color: '#74C0FC', quote: 'Başka', remark: 'kavram notu' }),
  ]
  it('filters by colour case-insensitively', () => {
    expect(filterHighlights(items, { colors: ['#74c0fc'] }).map((i) => i.id)).toEqual(['2'])
  })
  it('searches quote and remark, Turkish-folded', () => {
    expect(filterHighlights(items, { query: 'isik' }).map((i) => i.id)).toEqual(['1'])
    expect(filterHighlights(items, { query: 'KAVRAM' }).map((i) => i.id)).toEqual(['2'])
  })
  it('lists distinct colours', () => {
    expect(presentColors([...items, item({ id: '3', color: '#FFE066' })])).toEqual(['#ffe066', '#74C0FC'])
  })
})

describe('highlightsToMarkdown', () => {
  it('formats quotes with page and remarks', () => {
    const md = highlightsToMarkdown([
      item({ id: 'b', page: 12, quote: 'İkinci', remark: 'Not metni' }),
      item({ id: 'a', page: 2, quote: 'Birinci' }),
    ])
    expect(md).toBe('> Birinci (s. 2)\n\n> İkinci (s. 12)\n\nNot metni\n')
  })
})
