import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

// Dev-server only (seeds data through /src imports). Run:
//   PW_DEV=1 PW_PORT=4194 npx playwright test e2e/hunt-print.spec.ts --project=magicpad-landscape
const SHOT = 'C:/Users/Fatih/AppData/Local/Temp/claude/s/906408430502/scratchpad/shots/print.png'

declare global {
  interface Window {
    __prints: string[]
  }
}

/** Records every print() call (page or iframe) together with the HTML of the printed document. */
async function stubPrint(page: Page) {
  await page.addInitScript(() => {
    window.__prints = []
    const record = function (this: Window) {
      window.__prints.push(this.document.documentElement.outerHTML)
    }
    Window.prototype.print = record
    // srcdoc iframes do not reliably run init scripts: stub print on the frame window when the app reads it.
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      get() {
        const win = desc.get!.call(this) as Window | null
        if (win && win.print !== record) win.print = record.bind(win)
        return win
      },
    })
  })
}
async function seed(page: Page) {
  await page.goto('./')
  return page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
    await d.db.sources.add({ id: 'psrc', type: 'book', title: 'Saf Aklın Eleştirisi', authors: ['Immanuel Kant'], year: 1781, tags: [], collectionIds: [], createdAt: 1, updatedAt: 1 } as never)
    const table = {
      type: 'table',
      content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', content: [para('Kavram')] }, { type: 'tableHeader', content: [para('Anlam')] }] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [para('Duyarlık')] }, { type: 'tableCell', content: [para('Alıcılık yetisi')] }] },
      ],
    }
    const drawing = {
      type: 'drawing',
      attrs: {
        height: 240,
        strokes: [
          { t: 'pen', c: 'ink', w: 5, p: [60, 60, 0.5, 200, 120, 0.6, 340, 70, 0.5, 480, 140, 0.6, 620, 80, 0.5] },
          { t: 'highlighter', c: 'ink', w: 26, p: [60, 190, 1, 560, 190, 1] },
        ],
      },
    }
    const a = await d.createNote({
      sourceId: 'psrc',
      kind: 'quote',
      title: 'Duyarlık üzerine',
      plainText: 'Düşünceler içeriksiz boştur. Çalışma ğüşiöı',
      content: {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Ana fikir' }] },
          para('Düşünceler içeriksiz boştur. Çalışma ğüşiöı'),
          { type: 'blockquote', content: [para('Sezgisiz kavramlar boş, kavramsız sezgiler kördür.')] },
          { type: 'bulletList', content: [{ type: 'listItem', content: [para('birinci madde')] }, { type: 'listItem', content: [para('ikinci madde')] }] },
          table,
          drawing,
        ],
      } as never,
      pageStart: 12,
      pageEnd: 14,
      tags: ['felsefe'],
    })
    await d.createNote({ sourceId: 'psrc', kind: 'thought', title: 'İkinci', plainText: 'ikinci not metni', pageStart: 30 })
    return a.id as string
  })
}
const printed = (page: Page) => page.evaluate(() => window.__prints)

test('book export as PDF calls print with the notes', async ({ page }) => {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push(e.message))
  await stubPrint(page)
  await seed(page)
  await page.goto('./sources/psrc')
  await page.getByRole('button', { name: /Kaynak işlemleri|İşlemler|Diğer/ }).first().click()
  await page.getByRole('menuitem', { name: 'Dışa aktar' }).click()
  const dialog = page.getByRole('dialog', { name: 'Dışa aktar' })
  await expect(dialog.getByText('Yazdırma ekranında yazıcı olarak “PDF olarak kaydet”i seçin.')).toBeVisible()
  await dialog.getByRole('button', { name: 'PDF olarak kaydet' }).click()
  await expect.poll(async () => (await printed(page)).length).toBe(1)
  const html = (await printed(page))[0]
  expect(html).toContain('Düşünceler içeriksiz boştur. Çalışma ğüşiöı')
  expect(html).toContain('ikinci not metni')
  expect(html).toContain('<table>')
  expect(html).toContain('<svg')
  expect(html).toContain('Kaynakça')
  // The app itself stays where it was and the helper iframe is gone again.
  await expect(page).toHaveURL(/sources\/psrc/)
  await expect(page.locator('iframe[aria-hidden="true"]')).toHaveCount(0, { timeout: 5000 }).catch(() => undefined)

  // Screenshot of the generated print document.
  mkdirSync(dirname(SHOT), { recursive: true })
  const shot = await page.context().newPage()
  await shot.setViewportSize({ width: 794, height: 1123 })
  await shot.setContent(html)
  await shot.screenshot({ path: SHOT, fullPage: true })
  await shot.close()
  expect(errs).toEqual([])
})

test('note menu "PDF olarak kaydet" prints just that note', async ({ page }) => {
  await stubPrint(page)
  const id = await seed(page)
  await page.goto(`./notes/${id}`)
  await expect(page.locator('.ProseMirror')).toContainText('Düşünceler içeriksiz')
  await page.getByRole('button', { name: 'Not işlemleri' }).click()
  await page.getByRole('menuitem', { name: 'PDF olarak kaydet' }).click()
  await expect.poll(async () => (await printed(page)).length).toBe(1)
  const html = (await printed(page))[0]
  expect(html).toContain('<h1>Duyarlık üzerine</h1>')
  expect(html).toContain('Düşünceler içeriksiz boştur.')
  expect(html).toContain('Kant')
  expect(html).toContain('s. 12–14')
  expect(html).toContain('felsefe')
  expect(html).not.toContain('ikinci not metni')
})

const TREE_SHOT = 'C:/Users/Fatih/AppData/Local/Temp/claude/s/906408430502/scratchpad/shots/tree.png'

test('note tree block and sub-note choice in the PDF', async ({ page }) => {
  await stubPrint(page)
  await page.goto('./')
  const ids = await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    const mk = (title: string, parentId: string | null, text: string, extra: Record<string, unknown> = {}) =>
      d.createNote({ kind: 'free', title, plainText: text, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }, parentId, position: Date.now() + Math.random(), ...extra } as never)
    const parent = await mk('Kant çalışması', null, 'üst metin')
    const note = await mk('Duyarlık', parent.id, 'ortadaki not metni')
    const child = await mk('Uzay <b>', note.id, 'çocuk metni', { pageStart: 4, pageEnd: 6, kind: 'quote' })
    const grand = await mk('Zaman', child.id, 'torun metni')
    const trashed = await mk('Silinmiş alt', note.id, 'silinmiş metin')
    await d.trashNote(trashed.id)
    return { parent: parent.id, note: note.id, grand: grand.id }
  })

  const run = async (include: boolean) => {
    await page.goto(`./notes/${ids.note}`)
    await expect(page.locator('.ProseMirror')).toContainText('ortadaki not metni')
    await page.getByRole('button', { name: 'Not işlemleri' }).click()
    await page.getByRole('menuitem', { name: 'PDF olarak kaydet' }).click()
    const dialog = page.getByRole('dialog', { name: 'PDF olarak kaydet' })
    const box = dialog.getByLabel('Alt notları da ekle')
    await expect(box).toBeChecked()
    await expect(dialog.getByLabel('Başlıkları numaralandır')).toBeChecked()
    if (!include) await box.uncheck()
    const before = (await printed(page)).length
    await dialog.getByRole('button', { name: 'PDF olarak kaydet' }).click()
    await expect.poll(async () => (await printed(page)).length).toBe(before + 1)
    return (await printed(page))[before]
  }

  const withKids = await run(true)
  expect(withKids).toContain('Not ağacı')
  expect(withKids).toContain('<li class="up">')
  expect(withKids).toContain('Kant çalışması')
  expect(withKids).toContain('<li class="me">')
  expect(withKids).toContain('<li class="d1">')
  expect(withKids).toContain('1.1')
  expect(withKids).toContain('Zaman')
  expect(withKids).toContain('s. 4–6')
  expect(withKids).toContain('çocuk metni')
  expect(withKids).toContain('torun metni')
  expect(withKids).toContain('Üst not: Kant çalışması › Duyarlık')
  expect(withKids).not.toContain('Silinmiş alt')
  expect(withKids).not.toContain('silinmiş metin')

  mkdirSync(dirname(TREE_SHOT), { recursive: true })
  const shot = await page.context().newPage()
  await shot.setViewportSize({ width: 794, height: 1123 })
  await shot.setContent(withKids)
  await shot.screenshot({ path: TREE_SHOT, fullPage: true })
  await shot.close()

  const without = await run(false)
  expect(without).toContain('Not ağacı')
  expect(without).toContain('Uzay &lt;b&gt;') // still listed in the tree
  expect(without).not.toContain('çocuk metni')
  expect(without).not.toContain('torun metni')
})

test('a note without parent and children prints no tree', async ({ page }) => {
  await stubPrint(page)
  const id = await seed(page)
  await page.goto(`./notes/${id}`)
  await expect(page.locator('.ProseMirror')).toContainText('Düşünceler içeriksiz')
  await page.getByRole('button', { name: 'Not işlemleri' }).click()
  await page.getByRole('menuitem', { name: 'PDF olarak kaydet' }).click()
  await expect.poll(async () => (await printed(page)).length).toBe(1)
  expect((await printed(page))[0]).not.toContain('Not ağacı')
})
