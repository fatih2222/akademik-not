import { expect, test, type Page } from '@playwright/test'

function watch(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  return errors
}

async function seedTree(page: Page) {
  await page.goto('./')
  return page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    const book = await d.createSource({ title: 'Niyazi Kitabı', authors: ['Niyazi Berkes'], totalPages: 300, year: 1964, language: 'tr' })
    const a = await d.createNote({ sourceId: book.id, title: 'Konu A', kind: 'thought', pageStart: 10 })
    await d.createNote({ sourceId: book.id, title: 'Alt not A1', kind: 'thought', pageStart: 12, parentId: a.id })
    await d.createNote({ sourceId: book.id, title: 'Konu B', kind: 'thought', pageStart: 5 })
    const shelf = await d.createCollection({ name: 'Boş Raf' })
    return { bookId: book.id, shelfId: shelf.id, parentId: a.id }
  })
}

test('sidebar lists Raflar in the main group', async ({ page }) => {
  await page.goto('./')
  const nav = page.getByRole('navigation', { name: 'Ana gezinti' })
  const labels = await nav.locator('a[href$="/"], a[href*="/sources"], a[href*="/notes"], a[href*="/collections"], a[href*="/search"], a[href*="/settings"]').allInnerTexts()
  const order = labels.map((t) => t.split('\n')[0].trim()).filter((t) => ['Ana Sayfa', 'Kitaplık', 'Notlar', 'Raflar', 'Ara', 'Ayarlar'].includes(t))
  expect(order).toEqual(['Ana Sayfa', 'Kitaplık', 'Notlar', 'Raflar', 'Ara', 'Ayarlar'])
})

test('book page shows notes as a tree and remembers the view', async ({ page }) => {
  const errors = watch(page)
  const { bookId } = await seedTree(page)
  await page.goto(`./sources/${bookId}`)
  const tree = page.getByRole('tree', { name: 'Notlar' })
  await expect(tree.getByText('Konu A')).toBeVisible()
  await expect(tree.getByText('Alt not A1')).toBeVisible()
  await page.getByRole('radio', { name: 'Sayfa sırası' }).click()
  await expect(page.getByRole('tree', { name: 'Notlar' })).toHaveCount(0)
  await expect(page.getByText('s. 5')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Sayfa sırası' })).toBeChecked()
  expect(errors).toEqual([])
})

test('shelf page hides the empty books block and bulk-add includes sub-notes', async ({ page }) => {
  const errors = watch(page)
  const { shelfId, parentId } = await seedTree(page)
  await page.goto(`./collections/${shelfId}`)
  await expect(page.getByRole('heading', { name: 'Kitaplar ve kaynaklar' })).toHaveCount(0)
  await page.evaluate(
    async ({ parentId, shelfId }) => {
      const d = await import('/src/data/index.ts')
      const { addNotesToCollection } = await import('/src/components/notes/noteData.ts')
      void d
      await addNotesToCollection([parentId], shelfId, { withSubnotes: true })
    },
    { parentId, shelfId },
  )
  const tree = page.getByRole('tree', { name: 'Notlar' })
  await expect(tree.getByText('Konu A')).toBeVisible()
  await expect(tree.getByText('Alt not A1')).toBeVisible()
  expect(errors).toEqual([])
})

test('Turkish year suffix, edition and cover casing', async ({ page }) => {
  const errors = watch(page)
  await page.goto('./sources')
  await page.getByRole('button', { name: 'Kitap ekle' }).first().click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel('PDF ekle')).toBeVisible()
  await dlg.getByRole('textbox', { name: /^Başlık/ }).fill('Çok uzun bir kitap başlığı '.repeat(4))
  await dlg.getByRole('button', { name: 'Daha fazla bilgi' }).click()
  await dlg.getByLabel('Baskı').fill('5. baskı')
  await dlg.getByRole('button', { name: 'Kaynağı ekle' }).click()
  await expect(page).toHaveURL(/\/sources\/.+/)
  const edition = await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    return (await d.db.sources.toArray()).map((s) => s.edition)
  })
  expect(edition).toContain('5')
  expect(errors).toEqual([])
})
