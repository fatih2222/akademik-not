/**
 * Video tour for visual review (not a test suite): `npm run flows`.
 * Records short real app flows at the user's tablet size and copies each recording to
 * shots/videos/<flow>.webm. Pauses are deliberate so motion is visible. Needs the dev server (PW_DEV=1).
 */
import { expect, test, type Page } from '@playwright/test'
import { makePdf, swipe } from './helpers/pdf'

const PAUSE = 900

async function seed(page: Page) {
  // Seed in a side page: the recording must not show the seed data arriving (it looked like layout jumps).
  const side = await page.context().newPage()
  await side.goto('./')
  const ids = await side.evaluate(async () => {
    localStorage.setItem('akademik-not:prefs', JSON.stringify({ theme: 'light', scale: 'normal' }))
    const d = await import('/src/data/index.ts')
    const p1 = 'Hobbes, egemenliği toplum sözleşmesinin zorunlu sonucu olarak görür; doğa durumunda herkesin herkese karşı savaşı vardır.'
    const p2 = 'Locke ise mülkiyeti doğal hak sayar ve iktidarın sınırlarını bu hakla çizer.'
    const book = await d.createSource({ title: 'Devlet ve İktidar', authors: ['Thomas Hobbes'], totalPages: 412, currentPage: 128, status: 'reading', year: 1651, publisher: 'Yapı Kredi Yayınları', language: 'tr' })
    await d.createSource({ title: 'Türkiye’de Çağdaşlaşma', authors: ['Niyazi Berkes'], totalPages: 560, status: 'finished', year: 1964 })
    await d.createSource({ title: 'Toplum Sözleşmesi', authors: ['Jean-Jacques Rousseau'], totalPages: 180, status: 'to-read' })
    const note = await d.createNote({ sourceId: book.id, title: 'Egemenlik ve sözleşme', kind: 'thought', pageStart: 87, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: p1 }] }, { type: 'paragraph', content: [{ type: 'text', text: p2 }] }] }, plainText: `${p1}\n${p2}` })
    await d.createNote({ sourceId: book.id, title: 'Leviathan metaforu', kind: 'quote', pageStart: 120, plainText: 'Devlet, insanların ortak korkusundan doğan yapay bir insandır.' })
    await d.createNote({ title: 'Tez konusu fikirleri', plainText: 'Egemenlik kavramının Osmanlı-Türk düşüncesindeki dönüşümü.' })
    return { bookId: book.id, noteId: note.id }
  })
  await side.close()
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  return ids
}

const type = (page: Page, text: string) => page.keyboard.type(text, { delay: 70 })

/** Runs one flow, then saves its recording as shots/videos/<name>.webm. */
function flow(name: string, body: (page: Page) => Promise<void>) {
  test(name, async ({ page }) => {
    test.setTimeout(90_000)
    try {
      await body(page)
      await page.waitForTimeout(PAUSE)
    } finally {
      await page.close()
      await page.video()?.saveAs(`shots/videos/${name}.webm`)
    }
  })
}

flow('01-add-book', async (page) => {
  await seed(page)
  await page.goto('./sources')
  await page.waitForTimeout(PAUSE)
  await page.getByRole('button', { name: 'Kitap ekle' }).first().click()
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  await page.waitForTimeout(PAUSE)
  await dlg.getByRole('textbox', { name: /^Başlık/ }).click()
  await type(page, 'Leviathan')
  await dlg.getByLabel('Toplam sayfa').click()
  await type(page, '736')
  await page.waitForTimeout(PAUSE)
  await dlg.getByRole('button', { name: 'Kaynağı ekle' }).click()
  await expect(page.getByRole('main').getByText('Leviathan').first()).toBeVisible()
  await page.waitForTimeout(PAUSE * 2)
})

flow('02-pdf-scroll', async (page) => {
  await seed(page)
  await page.goto('./sources')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'PDF yükle' }).first().click()
  await (await chooser).setFiles({ name: 'makale.pdf', mimeType: 'application/pdf', buffer: makePdf(8) })
  await page.waitForURL(/\/(pdf|sources)\/./, { timeout: 10_000 })
  if (!/\/pdf\//.test(page.url())) await page.getByRole('link', { name: /PDF['’]i aç/ }).first().click()
  await page.waitForURL(/\/pdf\//, { timeout: 10_000 })
  await page.waitForTimeout(2000)
  // The reader opens in page mode (Sayfa): turn pages with keys and swipes, as on the tablet.
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(PAUSE)
  }
  for (let i = 0; i < 2; i++) {
    await swipe(page, -160)
    await page.waitForTimeout(PAUSE)
  }
  await swipe(page, 160)
  await page.waitForTimeout(PAUSE)
  await page.keyboard.press('ArrowLeft')
})

flow('03-slash-note', async (page) => {
  await seed(page)
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  const editor = page.locator('.ProseMirror')
  await expect(editor).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(PAUSE)
  await editor.click()
  await type(page, '/h2')
  await page.waitForTimeout(PAUSE)
  await page.keyboard.press('Enter')
  await type(page, 'Egemenlik kuramları')
  await page.keyboard.press('Enter')
  await type(page, 'Üç temel yaklaşım:')
  await page.keyboard.press('Enter')
  await type(page, '/liste')
  await page.waitForTimeout(PAUSE)
  await page.keyboard.press('Enter')
  await type(page, 'Hobbes')
  await page.keyboard.press('Enter')
  await type(page, 'Locke')
  await page.keyboard.press('Enter')
  await type(page, 'Rousseau')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await type(page, '/alıntı')
  await page.waitForTimeout(PAUSE)
  await page.keyboard.press('Enter')
  await type(page, 'İnsan özgür doğar, ama her yerde zincire vurulmuştur.')
  await page.waitForTimeout(PAUSE * 2)
})

flow('04-sidebar-palette', async (page) => {
  await seed(page)
  await page.waitForTimeout(PAUSE)
  const expand = page.getByRole('button', { name: 'Kenar çubuğunu genişlet' })
  const collapse = page.getByRole('button', { name: 'Kenar çubuğunu daralt' })
  if (await expand.isVisible()) {
    await expand.click()
    await page.waitForTimeout(PAUSE * 1.5)
    await collapse.click()
  } else {
    await collapse.click()
    await page.waitForTimeout(PAUSE * 1.5)
    await expand.click()
  }
  await page.waitForTimeout(PAUSE * 1.5)
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: 'Komut paleti' })).toBeVisible()
  await page.waitForTimeout(PAUSE)
  await type(page, 'egemen')
  await page.waitForTimeout(PAUSE)
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(500)
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(PAUSE)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Komut paleti' })).toBeHidden()
  await page.waitForTimeout(PAUSE)
})

flow('05-dark-theme', async (page) => {
  await seed(page)
  await page.goto('./settings')
  await page.getByRole('navigation', { name: 'Ayar bölümleri' }).getByRole('button', { name: 'Görünüm' }).click()
  await page.waitForTimeout(PAUSE)
  await page.getByRole('radiogroup', { name: 'Tema' }).getByRole('radio', { name: 'Koyu' }).click()
  await page.waitForTimeout(PAUSE * 1.5)
  await page.getByRole('radiogroup', { name: 'Tema' }).getByRole('radio', { name: 'Sepya' }).click()
  await page.waitForTimeout(PAUSE * 1.5)
  await page.getByRole('radiogroup', { name: 'Tema' }).getByRole('radio', { name: 'Koyu' }).click()
  await page.waitForTimeout(PAUSE)
  await page.goto('./')
  await page.waitForTimeout(PAUSE * 1.5)
  await page.goto('./sources')
  await page.waitForTimeout(PAUSE * 1.5)
})

flow('06-search', async (page) => {
  await seed(page)
  await page.goto('./search')
  const box = page.getByRole('combobox', { name: 'Ara' })
  await box.click()
  await page.waitForTimeout(PAUSE)
  await type(page, 'egemenlik')
  await page.waitForTimeout(PAUSE * 1.5)
  await page.getByRole('radio', { name: /Kaynaklar/ }).click()
  await page.waitForTimeout(PAUSE)
  await page.getByRole('radio', { name: /Notlar/ }).click()
  await page.waitForTimeout(PAUSE)
  await box.press('ArrowDown')
  await page.waitForTimeout(500)
  await box.press('Enter')
  await expect(page).toHaveURL(/\/notes\//)
  await page.waitForTimeout(PAUSE * 1.5)
})
