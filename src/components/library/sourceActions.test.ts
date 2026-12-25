import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db, listSources } from '../../data'
import { createSourceFromForm } from './sourceActions'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('createSourceFromForm', () => {
  it('still succeeds when saving the cover fails so the user does not create a duplicate book', async () => {
    const put = vi.spyOn(db.covers, 'put').mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
    const values = { type: 'book', title: 'Kitap', authors: [], tags: [], collectionIds: [] } as never
    const cover = { kind: 'set', blob: new Blob(['x']) } as never
    const created = await createSourceFromForm(values, cover)
    put.mockRestore()
    expect(created.title).toBe('Kitap')
    expect(await listSources()).toHaveLength(1)
  })
})
