import { expect, test, type Page } from '@playwright/test'

function watch(page: Page) {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
  return errs
}
async function newNote(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await expect(page).toHaveURL(/\/notes\/./)
  await expect(page.locator('.ProseMirror')).toBeVisible()
}
const dbNotes = (page: Page) => page.evaluate(async () => { const d = await import('/src/data/index.ts'); return (await d.db.notes.toArray()).map((n: any) => ({ id: n.id, title: n.title, plainText: n.plainText, sourceId: n.sourceId, deletedAt: n.deletedAt, content: n.content })) })

test('typing, reload mid typing, title', async ({ page }) => {
  const errs = watch(page)
  await newNote(page)
  await page.getByRole('textbox', { name: 'Başlık' }).fill('Başlık A')
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('Merhaba dünya')
  await expect(page.getByText('Kaydedildi')).toBeVisible()
  await page.keyboard.type(' ikinci')
  await page.reload()
  await expect(page.locator('.ProseMirror')).toContainText('Merhaba dünya ikinci')
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toHaveValue('Başlık A')
  expect(errs).toEqual([])
})

test('empty note is discarded when leaving it', async ({ page }) => {
  const errs = watch(page)
  await newNote(page)
  await page.goBack()
  await expect(page).not.toHaveURL(/\/notes\/./)
  await expect.poll(async () => (await dbNotes(page)).length).toBe(0)
  expect(errs).toEqual([])
})

test('drawing: draw, undo, erase, reload, delete', async ({ page }) => {
  const errs = watch(page)
  await newNote(page)
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('/çiz')
  await page.keyboard.press('Enter')
  const svg = page.getByRole('img', { name: 'Çizim' })
  await expect(page.getByRole('toolbar', { name: 'Çizim araçları' })).toBeVisible()
  const b = (await svg.boundingBox())!
  const stroke = async (y: number) => {
    await page.mouse.move(b.x + 50, b.y + y)
    await page.mouse.down()
    await page.mouse.move(b.x + 150, b.y + y + 20, { steps: 6 })
    await page.mouse.move(b.x + 250, b.y + y, { steps: 6 })
    await page.mouse.up()
  }
  await stroke(60); await stroke(120); await stroke(180)
  await expect(svg.locator('path[class*=stroke]')).toHaveCount(4)
  await page.getByRole('button', { name: 'Son çizgiyi geri al' }).click()
  await expect(svg.locator('path[class*=stroke]')).toHaveCount(3)
  await page.getByRole('radio', { name: /Kırmızı/ }).click()
  await stroke(240)
  await page.getByRole('button', { name: 'Silgi' }).click()
  await page.mouse.move(b.x + 150, b.y + 60 + 10)
  await page.mouse.down(); await page.mouse.move(b.x + 160, b.y + 70, { steps: 3 }); await page.mouse.up()
  const count = await svg.locator('path[class*=stroke]').count()
  console.log('after erase paths', count)
  await page.getByRole('button', { name: 'Bitti' }).click()
  await expect(page.getByRole('toolbar', { name: 'Çizim araçları' })).toBeHidden()
  await page.waitForTimeout(900)
  await page.reload()
  const svg2 = page.getByRole('img', { name: 'Çizim' })
  await expect(svg2).toBeVisible()
  expect(await svg2.locator('path[class*=stroke]').count()).toBe(count)
  await svg2.click()
  await page.getByRole('button', { name: 'Çizimi sil' }).click()
  await page.getByRole('button', { name: 'Sil', exact: true }).click()
  await expect(page.getByRole('img', { name: 'Çizim' })).toHaveCount(0)
  await page.keyboard.type('x')
  expect(errs).toEqual([])
})

async function seed(page: Page) {
  await page.goto('./')
  await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    const src = { id: 'src1', type: 'book', title: 'Kitap Bir', authors: ['Yazar'], tags: [], collectionIds: [], createdAt: 1, updatedAt: 1 } as any
    await d.db.sources.add(src)
    const a = await d.createNote({ sourceId: 'src1', kind: 'quote', title: 'Alfa', plainText: 'alfa metni', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'alfa metni' }] }] } as any, pageStart: 5 })
    await d.createNote({ sourceId: 'src1', kind: 'thought', title: 'Beta', plainText: 'beta', pageStart: 2 })
    await d.createNote({ kind: 'free', title: 'Gama', plainText: 'gama' })
    return a.id
  })
}

test('notes page: folders, filter, select, pin, trash+undo', async ({ page }) => {
  const errs = watch(page)
  await seed(page)
  await page.goto('./notes')
  await expect(page.getByRole('navigation', { name: 'Klasörler' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Klasörler' }).getByRole('button', { name: /Kitap Bir/ }).click()
  const tree = page.getByRole('tree', { name: 'Notlar' })
  await expect(tree.getByRole('treeitem')).toHaveCount(2)
  // page order inside a book
  expect((await tree.locator('[class*=label]').allInnerTexts())[0]).toBe('beta')
  // search
  await page.getByRole('searchbox', { name: 'Notlarda ara' }).fill('alfa')
  await expect(tree.getByRole('treeitem')).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'Notlarda ara' }).fill('')
  // select mode + trash
  await page.getByRole('button', { name: 'Seç', exact: true }).click()
  await tree.getByRole('checkbox', { name: /alfa/i }).click()
  await page.getByRole('button', { name: /Çöp/ }).click()
  await expect(tree.getByRole('treeitem')).toHaveCount(1)
  await page.getByRole('button', { name: 'Geri al' }).click()
  await expect(page.getByText('Notlar geri yüklendi.')).toBeVisible()
  await expect(tree.getByRole('treeitem')).toHaveCount(2)
  expect(errs).toEqual([])
})

test('sub-note inherits source; meta panel; backlinks', async ({ page }) => {
  const errs = watch(page)
  await seed(page)
  await page.goto('./notes')
  await page.getByRole('navigation', { name: 'Klasörler' }).getByRole('button', { name: /Kitap Bir/ }).click()
  await page.getByRole('button', { name: /Alfa.*alt not ekle/ }).click()
  await expect(page).toHaveURL(/notes\/./)
  await expect(page.getByRole('group', { name: 'Not özellikleri' }).getByText('Kitap Bir')).toBeVisible()
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('alt içerik [[')
  await page.keyboard.type('Alf')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1200)
  console.log(await page.locator('.ProseMirror').innerHTML())
  expect(errs).toEqual([])
})

test('note menu: trash right after typing, undo restores text; meta panel', async ({ page }) => {
  const errs = watch(page)
  await newNote(page)
  await page.getByRole('textbox', { name: 'Başlık' }).fill('Silinecek')
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('önemli metin')
  await page.getByRole('button', { name: 'Not işlemleri' }).click()
  await page.getByRole('menuitem', { name: 'Çöp kutusuna taşı' }).click()
  await expect(page).toHaveURL(/\/notes$/)
  await page.getByRole('button', { name: 'Geri al', exact: true }).click()
  await expect(page).toHaveURL(/notes\/./)
  await expect(page.locator('.ProseMirror')).toContainText('önemli metin')
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toHaveValue('Silinecek')
  // meta
  await page.getByRole('button', { name: 'Kaynak ekle' }).click()
  expect(errs).toEqual([])
})

test('meta panel sits in a right column on the landscape tablet', async ({ page, viewport }) => {
  test.skip(!viewport || viewport.width < 1100, 'landscape only')
  await newNote(page)
  await page.getByRole('button', { name: 'Kaynak ekle' }).click()
  const editor = (await page.locator('.ProseMirror').boundingBox())!
  const panel = (await page.getByText('Raflar', { exact: true }).boundingBox())!
  expect(panel.x).toBeGreaterThan(editor.x + editor.width - 20)
  expect(panel.y).toBeLessThan(editor.y + 300)
})

test('old /tags/* links land on the notes page', async ({ page }) => {
  await page.goto('./tags/felsefe')
  await expect(page).toHaveURL(/\/notes$/)
})

test('a long title wraps instead of clipping, and stays one line of data', async ({ page }) => {
  const errs = watch(page)
  await newNote(page)
  const t = page.getByRole('textbox', { name: 'Başlık' })
  const long = 'Çok uzun bir başlık İıŞşĞğÜüÖöÇç — Hermeneutik ve fenomenolojinin kesişim noktasında öznellik sorunu ve ötesi'
  await t.fill(long)
  const fits = await t.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)
  expect(fits).toBe(true)
  expect((await t.boundingBox())!.height).toBeGreaterThan(60)
  await page.keyboard.press('Enter')
  await page.keyboard.type('gövde')
  await expect(page.getByText('Kaydedildi')).toBeVisible()
  await page.reload()
  await expect(t).toHaveValue(long)
  expect(errs).toEqual([])
})

test('sidebar tree row menu: right-click, keyboard and the hover "⋯" button (mouse only)', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 640 }, hasTouch: false, isMobile: false })
  const page = await ctx.newPage()
  const errs = watch(page)
  // Force a mouse-like primary pointer (the dev machine may report a coarse one).
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'fine' }, { name: 'hover', value: 'hover' }] })
  await page.goto('./')
  await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    for (let i = 0; i < 3; i++) await d.createNote({ kind: 'free', title: 'Satır ' + i, plainText: 'x', position: i } as never)
  })
  await page.goto('./notes')
  const tree = page.getByRole('tree', { name: 'Sayfalar' })
  const link = tree.getByRole('link', { name: 'Satır 1' })
  const menu = page.getByRole('menu')
  const items = ['Aç', 'Alt not ekle', 'Taşı…', 'Sabitle', 'Çöp kutusuna taşı']

  await link.click({ button: 'right' })
  await expect(menu.getByRole('menuitem')).toHaveText(items)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

  const more = tree.getByRole('button', { name: /Satır 1.*menüsü/ })
  await page.mouse.move(700, 300)
  await expect(more).toHaveCSS('opacity', '0')
  await link.hover()
  await expect(more).toHaveCSS('opacity', '1')
  expect((await more.boundingBox())!.width).toBeGreaterThanOrEqual(28)
  await more.click()
  await expect(menu.getByRole('menuitem')).toHaveText(items)
  await page.keyboard.press('Escape')

  await link.focus()
  await page.keyboard.press('Shift+F10')
  await expect(menu.getByRole('menuitem')).toHaveText(items)
  await menu.getByRole('menuitem', { name: 'Çöp kutusuna taşı' }).click()
  await expect(tree.getByRole('link', { name: 'Satır 1' })).toHaveCount(0)

  await tree.getByRole('link', { name: 'Satır 0' }).focus()
  await page.keyboard.press('ContextMenu')
  await expect(menu.getByRole('menuitem')).toHaveCount(5)
  expect(errs).toEqual([])
  await ctx.close()

  // touch screens have no "⋯" (long-press is used there)
  const touch = await browser.newContext({ viewport: { width: 1200, height: 640 }, hasTouch: true, isMobile: true })
  const tp = await touch.newPage()
  await tp.goto('./')
  await tp.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    await d.createNote({ kind: 'free', title: 'Dokunmatik', plainText: 'x' } as never)
  })
  await tp.goto('./notes')
  await expect(tp.getByRole('tree', { name: 'Sayfalar' }).getByRole('link', { name: 'Dokunmatik' })).toBeVisible()
  await expect(tp.getByRole('button', { name: /menüsü/ })).toBeHidden()
  await touch.close()
})

test('home page: blocks appear together, "Okumaya devam et" never moves after it shows', async ({ page }) => {
  await page.goto('./')
  await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    await d.createSource({ title: 'Devlet ve İktidar', authors: ['Thomas Hobbes'], totalPages: 412, currentPage: 128, status: 'reading' })
    await d.createNote({ title: 'Tez konusu fikirleri', plainText: 'Egemenlik kavramı.' })
  })
  await page.reload()
  const h = page.getByRole('heading', { name: 'Okumaya devam et' })
  await expect(h).toBeVisible()
  const y0 = (await h.boundingBox())!.y
  await page.waitForTimeout(1200)
  expect((await h.boundingBox())!.y).toBe(y0)
  await expect(page.getByRole('heading', { name: 'Kaldığın yerden devam' })).toBeVisible()
})
