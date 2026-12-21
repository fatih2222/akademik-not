/**
 * Screenshot tour for visual review (not a test suite): `npm run shots`.
 * Seeds realistic data, then captures every main screen in light and dark theme
 * at the user's tablet size into shots/<theme>-<name>.png. Needs the dev server (PW_DEV=1).
 */
import { expect, test, type Page } from '@playwright/test'
import { makePdf } from './helpers/pdf'

async function seed(page: Page) {
  await page.goto('./')
  return page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    const p1 = 'Hobbes, egemenliği toplum sözleşmesinin zorunlu sonucu olarak görür; doğa durumunda herkesin herkese karşı savaşı vardır.'
    const p2 = 'Locke ise mülkiyeti doğal hak sayar ve iktidarın sınırlarını bu hakla çizer.'
    const book = await d.createSource({ title: 'Devlet ve İktidar', authors: ['Thomas Hobbes'], totalPages: 412, currentPage: 128, status: 'reading', year: 1651, publisher: 'Yapı Kredi Yayınları', language: 'tr' })
    await d.createSource({ title: 'Türkiye’de Çağdaşlaşma', authors: ['Niyazi Berkes'], totalPages: 560, status: 'finished', year: 1964 })
    await d.createSource({ title: 'Toplum Sözleşmesi', authors: ['Jean-Jacques Rousseau'], totalPages: 180, status: 'to-read' })
    await d.createSource({ title: 'Hukuk Felsefesi', authors: ['Hans Kelsen'], totalPages: 300, status: 'reading', currentPage: 40 })
    const note = await d.createNote({ sourceId: book.id, title: 'Egemenlik ve sözleşme', kind: 'thought', pageStart: 87, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: p1 }] }, { type: 'paragraph', content: [{ type: 'text', text: p2 }] }] }, plainText: `${p1}\n${p2}` })
    await d.createNote({ sourceId: book.id, title: 'Leviathan metaforu', kind: 'quote', pageStart: 120, plainText: 'Devlet, insanların ortak korkusundan doğan yapay bir insandır.' })
    await d.createNote({ title: 'Tez konusu fikirleri', plainText: 'Egemenlik kavramının Osmanlı-Türk düşüncesindeki dönüşümü.' })
    await d.createCollection({ name: 'Siyaset felsefesi' })
    return { bookId: book.id, noteId: note.id }
  })
}

async function shoot(page: Page, theme: string, name: string, dir = 'shots') {
  await page.waitForTimeout(600) // let springs and fades settle
  await page.screenshot({ path: `${dir}/${theme}-${name}.png` })
}

for (const theme of ['light', 'dark'] as const) {
  test(`tour (${theme})`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.addInitScript((t) => localStorage.setItem('akademik-not:prefs', JSON.stringify({ theme: t, scale: 'normal' })), theme)
    const { bookId, noteId } = await seed(page)

    await page.goto('./')
    await shoot(page, theme, '01-home')
    await page.goto('./sources')
    await shoot(page, theme, '02-library')
    await page.goto(`./sources/${bookId}`)
    await shoot(page, theme, '03-book')
    await page.goto(`./notes/${noteId}`)
    await shoot(page, theme, '04-note')
    await page.goto('./notes')
    await shoot(page, theme, '05-notes')
    await page.goto('./search?q=egemenlik')
    await shoot(page, theme, '06-search')
    await page.goto('./settings')
    await page.getByRole('navigation', { name: 'Ayar bölümleri' }).getByRole('button', { name: 'Görünüm' }).click()
    await shoot(page, theme, '07-settings')
    await page.goto('./sources?add=1')
    await shoot(page, theme, '08-add-book')
    await page.goto('./')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
    await page.keyboard.press('Control+k')
    await expect(page.getByRole('dialog', { name: 'Komut paleti' })).toBeVisible()
    await page.keyboard.type('ego')
    await shoot(page, theme, '09-palette')
    await page.keyboard.press('Escape')

    await page.goto('./sources')
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'PDF yükle' }).first().click()
    await (await chooser).setFiles({ name: 'makale.pdf', mimeType: 'application/pdf', buffer: makePdf(6) })
    await page.waitForURL(/\/(pdf|sources)\/./, { timeout: 10_000 })
    if (!/\/pdf\//.test(page.url())) await page.getByRole('link', { name: /PDF['’]i aç/ }).first().click()
    await page.waitForURL(/\/pdf\//, { timeout: 10_000 })
    await page.waitForTimeout(1500)
    await shoot(page, theme, '10-pdf')
  })
}

// Phone size (narrow drawer layout), light and dark: the main screens only. Saved to shots/phone/ so
// `npm run review` keeps its 20 tablet images (with 32 it stopped before answering).
for (const theme of ['light', 'dark'] as const) {
  test(`phone (${theme})`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript((t) => localStorage.setItem('akademik-not:prefs', JSON.stringify({ theme: t, scale: 'normal' })), theme)
    const { bookId, noteId } = await seed(page)
    for (const [path, name] of [['./', 'home'], ['./sources', 'library'], [`./sources/${bookId}`, 'book'], [`./notes/${noteId}`, 'note'], ['./notes', 'notes'], ['./settings', 'settings']] as const) {
      await page.goto(path)
      await shoot(page, theme, name, 'shots/phone')
    }
  })
}
