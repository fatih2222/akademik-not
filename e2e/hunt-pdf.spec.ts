import { expect, test, type Page } from '@playwright/test'
import { goToPage, makePdf, openPdf, pageLabel, selectText, setMode, trackErrors } from './helpers/pdf'

const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

/** Every top-bar control is inside the viewport (nothing clipped or hidden). */
async function expectTopBarVisible(page: Page) {
  const vw = page.viewportSize()!.width
  for (const name of ['Kaynak sayfası', 'Ara', 'İçindekiler', 'Not paneli', 'Tam ekran', 'Görünüm']) {
    const el = page.getByRole('toolbar', { name: 'PDF araç çubuğu' }).getByRole(name === 'Kaynak sayfası' ? 'link' : 'button', { name, exact: true })
    await expect(el, name).toBeVisible()
    const b = (await el.boundingBox())!
    expect(b.x, name).toBeGreaterThanOrEqual(0)
    expect(b.x + b.width, name).toBeLessThanOrEqual(vw)
  }
}

test('reader fits the screen; landscape keeps the spread beside the note panel, which takes the rest', async ({ page }, info) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(6, true), 'deneme-a4.pdf')
  const stage = page.locator('[data-paged-stage]')
  await expect(stage).toBeVisible({ timeout: 10_000 })
  await expectTopBarVisible(page)
  expect(await noOverflow(page)).toBe(true)
  // The page is fitted: nothing scrolls inside the reading area.
  const fits = await stage.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)
  expect(fits).toBe(true)
  const landscape = info.project.name.endsWith('landscape')
  if (landscape) await expect(stage).toHaveAttribute('data-spread', '')
  else await expect(stage).not.toHaveAttribute('data-spread', '')

  const before = (await page.locator('[data-page-number="1"]').boundingBox())!
  await page.getByRole('button', { name: 'Not paneli', exact: true }).click()
  await expect(page.getByRole('complementary', { name: 'Not paneli' })).toBeVisible()
  // Landscape: the pages (the spread when the panel keeps >= 30% of the width, else one page) stay
  // at full height, pushed left; the panel fills the remaining width.
  if (landscape) {
    const panel = (await page.getByRole('complementary', { name: 'Not paneli' }).boundingBox())!
    const total = (await page.locator('[data-split-root]').boundingBox())!.width
    const spread = (await stage.getAttribute('data-spread')) !== null
    if (spread) expect(panel.width).toBeGreaterThanOrEqual(Math.max(total * 0.2, 250) - 2)
    else expect(panel.width).toBeGreaterThanOrEqual(239)
    expect(panel.x + panel.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  }
  await expectTopBarVisible(page)
  expect(await noOverflow(page)).toBe(true)
  // Re-fitted to the smaller area, still entirely visible.
  await page.waitForTimeout(300)
  const after = (await page.locator('[data-page-number="1"]').boundingBox())!
  const area = (await stage.boundingBox())!
  expect(after.x).toBeGreaterThanOrEqual(area.x)
  expect(after.y + after.height).toBeLessThanOrEqual(area.y + area.height + 1)
  expect(after.x + after.width).toBeLessThanOrEqual(area.x + area.width + 1)
  if (!landscape) expect(after.height).toBeLessThan(before.height)
  // Landscape: the pages keep their full-height size beside the panel.
  if (landscape) expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(2)
  expect(errors).toEqual([])
})

test('page is remembered after reload; Kaydırma keeps it too', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(6, true), 'deneme-a4.pdf')
  await setMode(page, 'Sayfa')
  await goToPage(page, 4)
  await expect(page.getByLabel('PDF okuyucu')).toHaveAttribute('data-current-page', '4')
  await page.waitForTimeout(700)
  await page.reload()
  await expect(page.getByLabel('PDF okuyucu')).toHaveAttribute('data-current-page', '4', { timeout: 10_000 })
  await setMode(page, 'Kaydırma')
  await page.waitForTimeout(500)
  await expect(page.getByLabel('PDF okuyucu')).toHaveAttribute('data-current-page', '4')
  expect(await noOverflow(page)).toBe(true)
  await setMode(page, 'Sayfa')
  expect(errors).toEqual([])
})

test('full screen hides the bars; a centre tap shows them; the toggle brings everything back', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(3, true), 'deneme-a4.pdf')
  const root = page.getByLabel('PDF okuyucu')
  await expect(page.locator('[data-paged-stage]')).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Tam ekran', exact: true }).click()
  await expect(root).toHaveAttribute('data-fullscreen', '')
  await expect(root).toHaveAttribute('data-bars', 'hidden')
  const vp = page.viewportSize()!
  await page.touchscreen.tap(vp.width / 2, vp.height / 2)
  await expect(root).toHaveAttribute('data-bars', 'shown')
  await page.getByRole('button', { name: 'Tam ekrandan çık' }).click()
  await expect(root).not.toHaveAttribute('data-fullscreen', '')
  await expect(root).toHaveAttribute('data-bars', 'shown')
  await expectTopBarVisible(page)
  expect(errors).toEqual([])
})

test('search inside the PDF jumps to the match', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(5), 'sayfali.pdf')
  await page.getByRole('toolbar', { name: 'PDF araç çubuğu' }).getByRole('button', { name: 'Ara', exact: true }).click()
  await page.getByLabel('PDF içinde ara', { exact: true }).fill('Sayfa 4')
  await expect(page.getByText(/1 \/ 1/)).toBeVisible({ timeout: 15_000 })
  await expect(pageLabel(page)).toHaveText(/4/)
  await expect(page.locator('[data-hit-active]').first()).toBeInViewport({ timeout: 5000 })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('search')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('contents sheet: thumbnails jump and close the sheet', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(5), 'sayfali.pdf')
  await page.getByRole('button', { name: 'İçindekiler', exact: true }).click()
  const sheet = page.getByRole('complementary', { name: 'İçindekiler' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('radio', { name: 'Sayfalar' }).click()
  await sheet.getByRole('button', { name: 'Sayfa 5' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByLabel('PDF okuyucu')).toHaveAttribute('data-current-page', /[45]/)
  expect(errors).toEqual([])
})

test('highlight, quote into note panel', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(3), 'sayfali.pdf')
  await selectText(page)
  await page.getByRole('button', { name: 'Vurgula', exact: true }).click({ timeout: 5000 })
  await expect(page.getByText('Vurgu eklendi').first()).toBeVisible()
  await selectText(page)
  await page.getByRole('button', { name: 'Alıntı', exact: true }).click({ timeout: 5000 })
  await expect(page.getByRole('complementary', { name: 'Not paneli' })).toBeVisible()
  await expect(page.locator('.ProseMirror').getByText(/Sayfa 1/).first()).toBeVisible({ timeout: 10_000 })
  expect(errors).toEqual([])
})

test('Kaydırma on a long book: canvas memory stays bounded far into the book', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(161, true), 'uzun.pdf')
  await setMode(page, 'Kaydırma')
  await goToPage(page, 145)
  await expect(page.getByLabel('PDF okuyucu')).toHaveAttribute('data-current-page', '145', { timeout: 10_000 })
  // Scroll through a stretch of pages like a reader would.
  const reader = page.getByLabel('PDF okuyucu')
  for (let i = 0; i < 12; i++) {
    await reader.hover()
    await page.mouse.wheel(0, 900)
    await page.waitForTimeout(120)
  }
  await page.waitForTimeout(1500)
  const mpx = await page.evaluate(() => Array.from(document.querySelectorAll('canvas')).reduce((s, c) => s + c.width * c.height, 0) / 1e6)
  // Before the fix every page kept two full-size ink canvases: 1300M pixels here, which froze the tablet.
  expect(mpx).toBeLessThan(60)
  expect(errors).toEqual([])
})

test('Kaydırma fits the inner pages even when the cover is much smaller', async ({ page }) => {
  await openPdf(page, makePdf(20, true, [], [250, 400]), 'kucuk-kapak.pdf')
  await setMode(page, 'Kaydırma')
  await goToPage(page, 10)
  await page.waitForTimeout(800)
  const box = (await page.locator('[data-page-number="10"]').boundingBox())!
  const vw = page.viewportSize()!.width
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(vw)
})

test('keyboard paging keeps working after jumping to a page and after closing the view menu', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(20, true), 'klavye-deneme.pdf')
  await setMode(page, 'Sayfa')
  await goToPage(page, 10)
  const reader = page.getByLabel('PDF okuyucu')
  await expect(reader).toBeFocused()
  const before = Number(await reader.getAttribute('data-current-page'))
  await page.keyboard.press('PageDown')
  await expect.poll(async () => Number(await reader.getAttribute('data-current-page'))).toBeGreaterThan(before)
  await setMode(page, 'Kaydırma')
  await expect(reader).toBeFocused()
  expect(errors).toEqual([])
})

test('pages without ink hold no page-sized ink canvases, also zoomed in (memory)', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(30, true), 'bellek-deneme.pdf')
  await setMode(page, 'Sayfa')
  await goToPage(page, 12)
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+=')
  await page.waitForTimeout(1200)
  const big = await page.evaluate(() =>
    [...document.querySelectorAll('[data-ink-layer] canvas')].filter((c) => (c as HTMLCanvasElement).width * (c as HTMLCanvasElement).height > 10_000).length,
  )
  expect(big).toBe(0)
  expect(errors).toEqual([])
})

test('the note panel plus button leaves the cursor in the new note title', async ({ page }) => {
  await openPdf(page, makePdf(5, true), 'plus-odak-deneme.pdf')
  await page.getByRole('button', { name: 'Not paneli', exact: true }).click()
  await page.getByRole('complementary', { name: 'Not paneli' }).getByRole('button', { name: 'Yeni not' }).first().click()
  await expect(page.getByLabel('Not başlığı')).toBeFocused()
  await page.keyboard.type('abc')
  await expect(page.getByLabel('Not başlığı')).toHaveValue('abc')
})

test('in-book search: typing slowly keeps every letter in the field while matches are followed', async ({ page }) => {
  await openPdf(page, makePdf(30, true), 'yavas-arama.pdf')
  await page.getByRole('toolbar', { name: 'PDF araç çubuğu' }).getByRole('button', { name: 'Ara', exact: true }).click()
  const input = page.getByLabel('PDF içinde ara')
  await expect(input).toBeFocused()
  for (const ch of 'metni') {
    await page.keyboard.type(ch)
    await page.waitForTimeout(900) // long enough for the search to run and jump to a match
    await expect(input).toBeFocused()
  }
  await expect(input).toHaveValue('metni')
})
