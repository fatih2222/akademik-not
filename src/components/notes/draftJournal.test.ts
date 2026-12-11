import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../data'
import { createNote, getNote } from '../../data/repo'
import { journalEdit, recoverNoteDrafts } from './draftJournal'

class MemoryStorage {
  private m = new Map<string, string>()
  get length() { return this.m.size }
  key(i: number) { return [...this.m.keys()][i] ?? null }
  getItem(k: string) { return this.m.get(k) ?? null }
  setItem(k: string, v: string) { this.m.set(k, v) }
  removeItem(k: string) { this.m.delete(k) }
}

beforeEach(async () => {
  ;(globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage()
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('draft journal', () => {
  it('replays a journalled edit', async () => {
    const n = await createNote({ title: 'old' })
    await new Promise((r) => setTimeout(r, 3))
    journalEdit(n.id, { title: 'new' })
    expect(await recoverNoteDrafts()).toBe(1)
    expect((await getNote(n.id))?.title).toBe('new')
  })

  it('recovers a cleared page number (undefined survives JSON)', async () => {
    const n = await createNote({ title: 't', pageStart: 12, pageEnd: 14 })
    await new Promise((r) => setTimeout(r, 3))
    journalEdit(n.id, { pageStart: undefined, pageEnd: undefined, title: 'x' })
    await recoverNoteDrafts()
    const r = await getNote(n.id)
    expect(r?.title).toBe('x')
    expect(r?.pageStart).toBeUndefined()
    expect(r?.pageEnd).toBeUndefined()
  })

  it('a key set again after being cleared is not treated as cleared', async () => {
    const n = await createNote({ pageStart: 5 })
    await new Promise((r) => setTimeout(r, 3))
    journalEdit(n.id, { pageStart: undefined })
    journalEdit(n.id, { pageStart: 9 })
    await recoverNoteDrafts()
    expect((await getNote(n.id))?.pageStart).toBe(9)
  })
})
