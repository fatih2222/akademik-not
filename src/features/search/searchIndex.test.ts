import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNote, createSource, db, deleteNote, updateNote, updateSource } from '../../data'
import { SearchIndex } from './searchIndex'

let idx: SearchIndex

async function fresh() {
  await Promise.all([db.notes.clear(), db.sources.clear(), db.pdfPageTexts.clear(), db.collections.clear()])
  idx?.destroy()
  idx = new SearchIndex(db)
}

const titles = (q: string, extra = {}) =>
  idx.search({ query: q, ...extra }).hits.map((h) => `${h.type}:${h.title}`)

describe('SearchIndex', () => {
  beforeEach(fresh)
  afterAll(() => idx?.destroy())

  it('finds Turkish variants regardless of case/diacritics', async () => {
    await createNote({ title: 'Işık ve gölge', plainText: 'Platon mağara alegorisi' })
    await createNote({ title: 'Başka', plainText: 'ŞEHİR ve ÇİÇEK' })
    await idx.start()
    for (const q of ['Işık', 'ışık', 'ISIK', 'isik', 'IŞIK']) expect(titles(q)).toEqual(['note:Işık ve gölge'])
    expect(titles('sehir cicek')).toEqual(['note:Başka'])
    expect(titles('ŞEHİR')).toEqual(['note:Başka'])
    expect(titles('magara')).toEqual(['note:Işık ve gölge'])
  })

  it('supports prefix on the last term and fuzzy', async () => {
    await createNote({ title: 'Eleştiri', plainText: 'saf akıl eleştirisi' })
    await idx.start()
    expect(titles('saf ele')).toHaveLength(1)
    expect(titles('elestri')).toHaveLength(1) // typo
    expect(titles('ele saf')).toHaveLength(0) // prefix only on last term; 'ele' alone is no whole word (len<4 => no fuzzy)
  })

  it('AND semantics', async () => {
    await createNote({ title: 'a1', plainText: 'kant ahlak' })
    await createNote({ title: 'a2', plainText: 'kant bilgi' })
    await idx.start()
    expect(titles('kant ahlak')).toEqual(['note:a1'])
    expect(titles('kant')).toHaveLength(2)
  })

  it('finds notes through the source title and authors', async () => {
    const src = await createSource({ title: 'Saf Aklın Eleştirisi', authors: ['Immanuel Kant'] })
    await createNote({ title: 'Not 1', plainText: 'zaman uzay', sourceId: src.id, pageStart: 42 })
    await idx.start()
    const hits = idx.search({ query: "Kant'ın" }).hits
    expect(hits.map((h) => h.type).sort()).toEqual(['note', 'source'])
    const note = hits.find((h) => h.type === 'note')!
    expect(note.sourceTitle).toBe('Saf Aklın Eleştirisi')
    expect(note.page).toBe(42)
    expect(note.link).toMatch(/^\/notes\//)
    expect(titles('aklin elestirisi')).toHaveLength(2)
    expect(titles('s. 42')).toContain('note:Not 1')
  })

  it('searches PDF page texts and maps them to the source', async () => {
    const src = await createSource({ type: 'pdf', title: 'Makale', pdfFileId: 'f1' })
    await db.pdfPageTexts.bulkPut([
      { id: 'f1:1', fileId: 'f1', page: 1, text: 'Giriş bölümü' },
      { id: 'f1:2', fileId: 'f1', page: 2, text: 'Işığın hızı sabittir' },
    ])
    await idx.start()
    const hits = idx.search({ query: 'isigin' }).hits
    expect(hits).toHaveLength(1)
    expect(hits[0].type).toBe('pdf')
    expect(hits[0].link).toBe('/pdf/f1?page=2')
    expect(hits[0].sourceId).toBe(src.id)
    expect(hits[0].page).toBe(2)
  })

  it('quoted phrases post-filter', async () => {
    await createNote({ title: 'p1', plainText: 'saf akıl nedir' })
    await createNote({ title: 'p2', plainText: 'saf bir akıl' })
    await idx.start()
    expect(titles('saf akil')).toHaveLength(2)
    expect(titles('"saf akıl"')).toEqual(['note:p1'])
    expect(titles('"SAF AKIL" nedir')).toEqual(['note:p1'])
  })

  it('filters work and an empty query browses recent notes', async () => {
    const src = await createSource({ title: 'Kitap', tags: ['felsefe'] })
    const a = await createNote({ title: 'Alfa', kind: 'quote', sourceId: src.id, tags: ['x'] })
    await createNote({ title: 'Beta', kind: 'thought', tags: ['y'] })
    await updateNote(a.id, { title: 'Alfa' })
    await idx.start()
    const all = idx.search({ query: '' })
    expect(all.isBrowse).toBe(true)
    expect(all.hits.map((h) => h.title).sort()).toEqual(['Alfa', 'Beta'])
    expect(idx.search({ query: '', kind: 'quote' }).hits.map((h) => h.title)).toEqual(['Alfa'])
    expect(idx.search({ query: '', tag: 'y' }).hits.map((h) => h.title)).toEqual(['Beta'])
    expect(idx.search({ query: '', sourceId: src.id }).hits.map((h) => h.type).sort()).toEqual(['note', 'source'])
    expect(titles('alfa', { kind: 'thought' })).toEqual([])
  })

  it('keeps itself fresh on create/update/delete', async () => {
    await idx.start()
    const src = await createSource({ title: 'Eski ad', authors: ['Hegel'] })
    const n = await createNote({ title: 'Yeni', plainText: 'diyalektik', sourceId: src.id })
    await idx.flush()
    expect(titles('diyalektik')).toEqual(['note:Yeni'])
    expect(titles('hegel')).toHaveLength(2)

    await updateNote(n.id, { plainText: 'ontoloji' })
    await idx.flush()
    expect(titles('diyalektik')).toEqual([])
    expect(titles('ontoloji')).toEqual(['note:Yeni'])

    await updateSource(src.id, { authors: ['Marx'] })
    await idx.flush()
    expect(titles('hegel')).toEqual([])
    expect(titles('marx')).toHaveLength(2)

    await deleteNote(n.id)
    await db.pdfPageTexts.put({ id: 'z:1', fileId: 'z', page: 1, text: 'sonradan eklendi' })
    await idx.flush()
    expect(titles('ontoloji')).toEqual([])
    expect(titles('sonradan')).toHaveLength(1)
  })

  it('reconcile rebuilds when counts diverge', async () => {
    await idx.start()
    await db.notes.put({
      id: 'raw', sourceId: null, kind: 'free', title: 'Gizli', content: null, plainText: '', tags: [], collectionIds: [], createdAt: 1, updatedAt: 1,
    })
    // simulate a missed hook
    idx.destroy()
    await idx.reconcile()
    expect(titles('gizli')).toEqual(['note:Gizli'])
  })

  it('builds ~3000 pdf pages', async () => {
    const rows = Array.from({ length: 3000 }, (_, i) => ({
      id: `f:${i}`, fileId: 'f', page: i + 1, text: `sayfa ${i} metin ${i === 1234 ? 'nadirkelime' : 'ortak'} ` + 'lorem ipsum '.repeat(30),
    }))
    await db.pdfPageTexts.bulkPut(rows)
    await idx.start()
    expect(idx.getStatus()).toBe('ready')
    expect(titles('nadirkelime')).toHaveLength(1)
  }, 30000)
})

describe('SearchIndex trash', () => {
  beforeEach(fresh)

  it('excludes trashed notes/sources/pdf pages on build and incrementally', async () => {
    const { addPdf, trashNote, trashSource, restoreNote, restoreSource } = await import('../../data')
    const { source, pdfFile } = await addPdf(new File([new Uint8Array([1])], 'zebra.pdf'))
    await db.pdfPageTexts.put({ id: `${pdfFile.id}:1`, fileId: pdfFile.id, page: 1, text: 'kuantum fizigi' })
    const keep = await createNote({ title: 'Kuantum notu', plainText: 'kuantum' })
    const gone = await createNote({ title: 'Kuantum cop', plainText: 'kuantum' })
    await trashNote(gone.id)
    await idx.start() // build excludes trashed note
    expect(titles('kuantum').sort()).toEqual(['note:Kuantum notu', 'pdf:zebra'])
    await restoreNote(gone.id)
    await idx.flush()
    expect(titles('kuantum')).toHaveLength(3)
    await trashNote(gone.id)
    await idx.flush()
    expect(titles('kuantum')).toHaveLength(2)

    await trashSource(source.id, { withNotes: false })
    await idx.flush()
    expect(titles('kuantum')).toEqual(['note:Kuantum notu'])
    expect(titles('zebra')).toEqual([])
    await idx.reconcile() // counts must still agree (no rebuild loop)
    await restoreSource(source.id)
    await idx.flush()
    expect(titles('zebra')).toEqual(['source:zebra'])
    expect(titles('kuantum')).toHaveLength(2)
    expect(keep.id).toBeTruthy()

    // a fresh index built while the source is trashed also excludes it
    await trashSource(source.id, { withNotes: false })
    const idx2 = new SearchIndex(db)
    await idx2.start()
    expect(idx2.search({ query: 'zebra' }).hits).toHaveLength(0)
    expect(idx2.search({ query: 'kuantum' }).hits.map((h) => h.type)).toEqual(['note'])
    idx2.destroy()
  })
})

describe('SearchIndex operators, staleness and page text', () => {
  beforeEach(fresh)

  it('applies operators and exclusions', async () => {
    const kant = await createSource({ title: 'Saf Aklın Eleştirisi', authors: ['Immanuel Kant'], tags: ['felsefe'] })
    await createNote({ title: 'A', plainText: 'zaman uzay kuram', kind: 'quote', sourceId: kant.id, pageStart: 50, tags: ['ahlak'] })
    await createNote({ title: 'B', plainText: 'zaman bilgi', kind: 'thought', sourceId: kant.id, pageStart: 5 })
    await createNote({ title: 'C', plainText: 'zaman serbest' })
    await idx.start()
    expect(titles('zaman tür:alıntı')).toEqual(['note:A'])
    expect(titles('zaman sayfa:40-60')).toEqual(['note:A'])
    expect(titles('zaman yazar:kant').sort()).toEqual(['note:A', 'note:B'])
    expect(titles('zaman kaynak:"saf aklın" etiket:ahlak')).toEqual(['note:A'])
    expect(titles('zaman -kuram').sort()).toEqual(['note:B', 'note:C'])
    expect(titles('zaman -"zaman bilgi"').sort()).toEqual(['note:A', 'note:C'])
    // operator-only queries browse
    const r = idx.search({ query: 'etiket:felsefe' })
    expect(r.isBrowse).toBe(true)
    expect(r.hits.map((h) => h.type)).toEqual(['source'])
    expect(titles('tür:kitap').sort()).toEqual(['source:Saf Aklın Eleştirisi'])
  })

  it('keeps PDF page text out of memory and verifies phrases/exclusions on demand', async () => {
    await createSource({ type: 'pdf', title: 'Makale', pdfFileId: 'f9' })
    await db.pdfPageTexts.bulkPut([
      { id: 'f9:1', fileId: 'f9', page: 1, text: 'saf akıl nedir' },
      { id: 'f9:2', fileId: 'f9', page: 2, text: 'saf bir akıl kuram' },
    ])
    await idx.start()
    const sync = idx.search({ query: '"saf akıl"' })
    expect(sync.needsText).toBe(true)
    expect(sync.hits.every((h) => h.text === '')).toBe(true)
    const full = await idx.searchFull({ query: '"saf akıl"' })
    expect(full.hits.map((h) => h.page)).toEqual([1])
    expect((await idx.searchFull({ query: 'saf -kuram' })).hits.map((h) => h.page)).toEqual([1])
    expect(await idx.getPageText('f9:2')).toBe('saf bir akıl kuram')
    expect((await idx.searchFull({ query: 'saf sayfa:2' })).hits.map((h) => h.page)).toEqual([2])
  })

  it('catches edits made through another connection (other tab) and restores', async () => {
    await createNote({ title: 'Eski', plainText: 'ilk metin' })
    await idx.start()
    expect(titles('ilk')).toHaveLength(1)
    const { AkademikNotDB } = await import('../../data/db')
    const other = new AkademikNotDB(db.name) // hooks of `idx` do not see this connection
    const [n] = await other.notes.toArray()
    await other.notes.put({ ...n, plainText: 'degisti', updatedAt: n.updatedAt + 5 })
    await other.notes.put({ ...n, id: 'yeni', title: 'Yeni', plainText: 'eklendi', updatedAt: 99 })
    await vi.waitFor(() => expect(titles('degisti').length + titles('eklendi').length).toBe(2), { timeout: 3000 })
    expect(titles('ilk')).toEqual([])
    // clear + bulkAdd with the same count (restore of another backup)
    const all = await other.notes.toArray()
    await other.transaction('rw', other.notes, async () => {
      await other.notes.clear()
      await other.notes.bulkAdd(all.map((x) => ({ ...x, plainText: 'restored', updatedAt: x.updatedAt + 1 })))
    })
    await vi.waitFor(() => expect(titles('restored')).toHaveLength(2), { timeout: 3000 })
    expect(titles('degisti')).toEqual([])
    other.close()
  })
})
