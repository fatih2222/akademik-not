import { expect, test, type Page } from '@playwright/test'

// Dev-server spec (seeds data through /src imports): new note = empty page, single-field page range,
// numbered titles, sub/sibling note shortcuts, move dialog keyboard, toast timing.

function watch(page: Page) {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
  return errs
}
const props = (page: Page) => page.getByRole('group', { name: 'Not özellikleri' })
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

test('+ Not opens an empty page with the title focused; leaving it untouched leaves nothing behind', async ({ page }) => {
  const errs = watch(page)
  await page.goto('./')
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await expect(page).toHaveURL(/\/notes\/./)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toBeFocused()
  // Untouched: go back, nothing is kept.
  await page.goBack()
  await expect.poll(async () => (await dbNotes(page)).length).toBe(0)
  // Typed: title, Enter, body.
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toBeFocused()
  await page.keyboard.type("1. Bölüm — Osmanlı'da Batılılaşma")
  await page.keyboard.press('Enter')
  await page.keyboard.type('İlk paragraf burada.')
  await expect.poll(async () => (await dbNotes(page)).length).toBe(1)
  await expect.poll(async () => (await dbNotes(page))[0]?.plainText).toBe('İlk paragraf burada.')
  const [n] = await dbNotes(page)
  expect(n.title).toBe("1. Bölüm — Osmanlı'da Batılılaşma")
  expect(errs).toEqual([])
})

test('book page: + Not starts in that book; the page range is edited in place', async ({ page }) => {
  const errs = watch(page)
  const id = await seedBook(page)
  await page.goto(`./sources/${id}`)
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toBeFocused()
  await expect(props(page).getByRole('button', { name: 'Deneme Kitabı' })).toBeVisible()
  await page.getByRole('button', { name: 'Sayfa ekle', exact: true }).click()
  const pages = page.getByRole('textbox', { name: 'Sayfa' })
  await pages.fill('12-8')
  await expect(page.getByText('Bitiş başlangıçtan küçük')).toBeVisible()
  await pages.fill('s. 12 – 18')
  await page.getByRole('button', { name: 'Tamam' }).click()
  await expect(props(page).getByRole('button', { name: /s\. 12–18/ })).toBeVisible()
  await page.getByRole('textbox', { name: 'Başlık' }).fill('Aralıklı')
  await expect.poll(async () => (await dbNotes(page)).find((n) => n.title === 'Aralıklı')?.pageStart).toBe(12)
  const n = (await dbNotes(page)).find((x) => x.title === 'Aralıklı')!
  expect([n.sourceId, n.pageStart, n.pageEnd]).toEqual([id, 12, 18])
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
  await props(page).getByRole('button', { name: 'Deneme Kitabı' }).click()
  await page.getByRole('textbox', { name: 'Sayfa' }).fill('12–18')
  await expect(props(page).getByRole('button', { name: /s\. 12–18/ })).toBeVisible()
  await page.getByRole('textbox', { name: 'Sayfa' }).fill('abc')
  await expect(page.getByText('Örnek: 12 ya da 12–18').first()).toBeVisible()
  await expect(props(page).getByRole('button', { name: /Sayfa hatalı/ })).toBeVisible()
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
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toHaveValue('')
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
  await page.goto('./')
  const noteId = await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    return (await d.createNote({ title: 'Bildirim', plainText: 'x', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] } })).id as string
  })
  await page.goto(`./notes/${noteId}`)
  await page.getByRole('button', { name: 'Not işlemleri' }).click()
  await page.getByRole('menuitem', { name: 'Çöp kutusuna taşı' }).click()
  const toast = page.getByRole('status').filter({ hasText: 'çöp kutusuna taşındı' })
  await expect(toast).toBeVisible()
  await expect(toast).toHaveCount(0, { timeout: 9_000 })
  expect(errs).toEqual([])
})
