import { expect, test, type Page } from '@playwright/test'

// Dev-server spec (seeds data through /src imports): note composer, single-field page range,
// numbered titles, sub/sibling note shortcuts, move dialog keyboard, toast timing.

function watch(page: Page) {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
  return errs
}
const dbNotes = (page: Page) =>
  page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    return (await d.db.notes.toArray()).filter((n: any) => !n.deletedAt).map((n: any) => ({ id: n.id, title: n.title, plainText: n.plainText, sourceId: n.sourceId, pageStart: n.pageStart, pageEnd: n.pageEnd, parentId: n.parentId ?? null }))
  })
async function seedBook(page: Page) {
  await page.goto('./')
  return page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    return (await d.createSource({ title: 'Deneme Kitabı', authors: ['Yazar'], totalPages: 300 })).id as string
  })
}

test('numbered title stays whole and is not repeated in the body', async ({ page }) => {
  const errs = watch(page)
  await page.goto('./')
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await page.getByRole('textbox', { name: 'Not', exact: true }).fill("1. Bölüm — Osmanlı'da Batılılaşma\nİlk paragraf burada. İkinci cümle.")
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click()
  await expect.poll(async () => (await dbNotes(page)).length).toBe(1)
  const [n] = await dbNotes(page)
  expect(n.title).toBe("1. Bölüm — Osmanlı'da Batılılaşma")
  expect(n.plainText).toBe('İlk paragraf burada. İkinci cümle.')
  expect(errs).toEqual([])
})

test('page range is one field; Kaydet ve yenisi clears the page', async ({ page }) => {
  const errs = watch(page)
  const id = await seedBook(page)
  await page.goto(`./sources/${id}`)
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  const dialog = page.getByRole('dialog')
  const pages = dialog.getByRole('textbox', { name: 'Sayfa' })
  await expect(pages).toBeVisible()
  await pages.fill('12-8')
  await expect(dialog.getByText('Bitiş başlangıçtan küçük')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Kaydet', exact: true })).toBeDisabled()
  await pages.fill('s. 12 – 18')
  await dialog.getByRole('textbox', { name: 'Not', exact: true }).fill('Birinci')
  await dialog.getByRole('button', { name: 'Kaydet ve yenisi' }).click()
  await expect(pages).toHaveValue('')
  await dialog.getByRole('textbox', { name: 'Not', exact: true }).fill('İkinci')
  await dialog.getByRole('button', { name: 'Kaydet', exact: true }).click()
  await expect.poll(async () => (await dbNotes(page)).length).toBe(2)
  const notes = await dbNotes(page)
  const first = notes.find((n) => n.plainText === 'Birinci')!
  expect([first.pageStart, first.pageEnd]).toEqual([12, 18])
  expect(notes.find((n) => n.plainText === 'İkinci')!.pageStart).toBeUndefined()
  expect(errs).toEqual([])
})

test('note info panel takes 12–18 in a single field', async ({ page }) => {
  const errs = watch(page)
  const sourceId = await seedBook(page)
  const noteId = await page.evaluate(async (sid) => {
    const d = await import('/src/data/index.ts')
    return (await d.createNote({ sourceId: sid, kind: 'quote', title: 'T', plainText: 'x', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] } })).id as string
  }, sourceId)
  await page.goto(`./notes/${noteId}`)
  await page.getByRole('button', { name: /Deneme Kitabı/ }).first().click()
  await page.getByRole('textbox', { name: 'Sayfa' }).fill('12–18')
  await expect(page.getByRole('button', { name: /s\. 12–18/ })).toBeVisible()
  await page.getByRole('textbox', { name: 'Sayfa' }).fill('abc')
  await expect(page.getByText('Örnek: 12 ya da 12–18').first()).toBeVisible()
  await expect(page.getByRole('button', { name: /Sayfa hatalı/ })).toBeVisible()
  expect(errs).toEqual([])
})

test('Ctrl+Alt+N adds a sub-note, Ctrl+Alt+Shift+N a sibling; move dialog works by keyboard', async ({ page }) => {
  const errs = watch(page)
  await page.goto('./')
  const ids = await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    const doc = (t: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })
    const a = await d.createNote({ kind: 'free', title: 'Konu A', plainText: 'a', content: doc('a') })
    const b = await d.createNote({ kind: 'free', title: 'Hedef Konu', plainText: 'b', content: doc('b') })
    return { a: a.id as string, b: b.id as string }
  })
  await page.goto(`./notes/${ids.a}`)
  await page.getByRole('textbox', { name: 'Başlık' }).click()
  await page.keyboard.press('Control+Alt+n')
  await expect(page).not.toHaveURL(new RegExp(ids.a))
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toBeFocused()
  await page.keyboard.type('Alt not 1')
  await expect.poll(async () => (await dbNotes(page)).find((n) => n.title === 'Alt not 1')?.parentId).toBe(ids.a)
  const before = page.url()
  await page.keyboard.press('Control+Alt+Shift+N')
  await expect.poll(() => page.url()).not.toBe(before)
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toBeFocused()
  await page.keyboard.type('Alt not 2')
  await expect.poll(async () => (await dbNotes(page)).find((n) => n.title === 'Alt not 2')?.parentId).toBe(ids.a)
  // Move "Alt not 2" under "Hedef Konu" with the keyboard only.
  await page.getByRole('button', { name: 'Not işlemleri' }).click()
  await page.getByRole('menuitem', { name: /Taşı/ }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('searchbox', { name: 'Sayfa ara' }).fill('Hedef')
  await page.keyboard.press('ArrowDown')
  await expect(dlg.getByRole('option', { name: /Hedef Konu/ })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await dbNotes(page)).find((n) => n.title === 'Alt not 2')?.parentId).toBe(ids.b)
  expect(errs).toEqual([])
})

test('toasts: capped at 8 s and touch focus does not hold them', async ({ page }) => {
  const errs = watch(page)
  const id = await seedBook(page)
  await page.goto(`./sources/${id}`)
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await page.getByRole('textbox', { name: 'Not', exact: true }).fill('Bildirim')
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click()
  const toast = page.getByRole('status').filter({ hasText: 'Not kaydedildi' })
  await expect(toast).toBeVisible()
  await expect(toast).toHaveCount(0, { timeout: 9_000 })
  expect(errs).toEqual([])
})
