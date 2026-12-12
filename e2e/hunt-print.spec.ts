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
