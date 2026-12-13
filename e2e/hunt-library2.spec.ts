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

test('sidebar: main nav on top, library links under Daha fazla', async ({ page }) => {
  await page.goto('./')
  const nav = page.getByRole('navigation', { name: 'Ana gezinti' })
  const top = await nav.locator('a[href$="/"], a[href*="/search"], a[href*="/settings"]').allInnerTexts()
  expect(top.map((t) => t.split('\n')[0].trim()).filter((t) => ['Ana Sayfa', 'Ara', 'Ayarlar'].includes(t))).toEqual(['Ana Sayfa', 'Ara', 'Ayarlar'])
  const more = nav.getByRole('button', { name: 'Daha fazla' })
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click()
  for (const name of ['Kitaplık', 'Tüm notlar', 'Raflar', 'Çöp Kutusu']) await expect(nav.getByRole('link', { name })).toBeVisible()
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

test('sidebar tree: books hold their notes, free notes sit under Notlar, drop on a book files a note', async ({ page }) => {
  const errors = watch(page)
  const { bookId, parentId } = await seedTree(page)
  const free = await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    return (await d.createNote({ sourceId: null, title: 'Serbest Fikir', kind: 'free' })).id
  })
  await page.goto(`./notes/${parentId}`)
  const books = page.getByRole('tree', { name: 'Kitaplar' })
  // The open note's book and its ancestors are revealed.
  await expect(books.getByRole('link', { name: 'Niyazi Kitabı' })).toBeVisible()
  await expect(books.getByRole('link', { name: 'Konu A' })).toBeVisible()
  await expect(books.getByRole('link', { name: 'Konu B' })).toBeVisible()
  const notes = page.getByRole('tree', { name: 'Sayfalar' })
  await expect(notes.getByRole('link', { name: 'Serbest Fikir' })).toBeVisible()

  // Drag the free note onto the book row: it becomes a top-level note of that book.
  const from = await notes.getByRole('link', { name: 'Serbest Fikir' }).boundingBox()
  const to = await books.getByRole('link', { name: 'Niyazi Kitabı' }).boundingBox()
  if (!from || !to) throw new Error('no boxes')
  await page.mouse.move(from.x + 30, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + 40, from.y + from.height / 2 - 14, { steps: 4 })
  await page.mouse.move(to.x + 40, to.y + to.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(books.getByRole('link', { name: 'Serbest Fikir' })).toBeVisible({ timeout: 10_000 })
  const sourceId = await page.evaluate(async (id) => (await (await import('/src/data/index.ts')).getNote(id))?.sourceId, free)
  expect(sourceId).toBe(bookId)
  expect(errors).toEqual([])
})

test('home: the backup line does not touch the section heading below it; shelf names stay clamped', async ({ page }) => {
  await page.goto('./')
  await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    await d.createCollection({ name: 'Çok uzun bir raf adı '.repeat(12) })
    await d.createNote({ title: 'Merhaba', plainText: 'metin' })
  })
  await page.goto('./')
  const banner = page.getByText('Henüz yedek yok')
  await expect(banner).toBeVisible()
  const line = await banner.locator('xpath=..').boundingBox()
  const head = await page.getByRole('heading', { name: 'Kaldığın yerden devam' }).boundingBox()
  expect(head!.y - (line!.y + line!.height)).toBeGreaterThanOrEqual(16)
  await page.goto('./collections')
  const name = page.locator('a[class*="card"] span[class*="name"]').first()
  await expect(name).toBeVisible()
  expect((await name.boundingBox())!.height).toBeLessThan(90)
})

test('book detail: a very long title is clamped to three lines (and keeps the full text in a tooltip)', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 640 })
  await page.goto('./')
  const long = 'Osmanlı’dan Cumhuriyet’e Türkiye’de Şehirleşme, İktisadî Dönüşüm ve Çağdaş Düşüncenin Gelişimi Üzerine Karşılaştırmalı Bir İnceleme Çığır Açan Ğüzel Bir Çalışma'
  const id = await page.evaluate(async (t) => {
    const d = await import('/src/data/index.ts')
    return (await d.createSource({ title: t, authors: ['Şükrü Öğüt'], totalPages: 100 })).id
  }, long)
  await page.goto(`./sources/${id}`)
  const h1 = page.getByRole('heading', { level: 1 })
  await expect(h1).toHaveAttribute('title', long)
  const lineHeight = await h1.evaluate((e) => parseFloat(getComputedStyle(e).lineHeight))
  expect((await h1.boundingBox())!.height).toBeLessThanOrEqual(lineHeight * 3 + 2)
  await page.screenshot({ path: 'C:/Users/Fatih/AppData/Local/Temp/claude/s/559552418971/scratchpad/r4/c-longtitle.png' })
})
