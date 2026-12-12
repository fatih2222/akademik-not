import { expect, test } from '@playwright/test'
import { goToPage, makePdf, openPdf, pageLabel, setMode, swipe, trackErrors } from './helpers/pdf'

test('PDF reader: Sayfa mode by default, keys, swipe, edge taps, resume', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(5))
  const stage = page.locator('[data-paged-stage]')
  await expect(stage).toBeVisible({ timeout: 10_000 })
  await expect(pageLabel(page)).toHaveText(/^1 \/ 5$/)

  // Keyboard
  await page.getByLabel('PDF okuyucu').focus()
  await page.keyboard.press('ArrowRight')
  await expect(pageLabel(page)).toHaveText('2 / 5')
  await page.keyboard.press('PageDown')
  await expect(pageLabel(page)).toHaveText('3 / 5')
  await page.keyboard.press('ArrowLeft')
  await expect(pageLabel(page)).toHaveText('2 / 5')

  // Swipe: left = next, right = previous; short or diagonal drags do nothing.
  await swipe(page, -120)
  await expect(pageLabel(page)).toHaveText('3 / 5')
  await swipe(page, 120)
  await expect(pageLabel(page)).toHaveText('2 / 5')
  await swipe(page, -40)
  await swipe(page, -120, 120)
  await expect(pageLabel(page)).toHaveText('2 / 5')

  // Edge taps (outer quarter) turn the page; the bottom bar buttons too.
  const box = (await stage.boundingBox())!
  await page.touchscreen.tap(box.x + box.width - 12, box.y + box.height / 2)
  await expect(pageLabel(page)).toHaveText('3 / 5')
  await page.touchscreen.tap(box.x + 12, box.y + box.height / 2)
  await expect(pageLabel(page)).toHaveText('2 / 5')
  await page.getByRole('button', { name: 'Sonraki sayfa' }).click()
  await expect(pageLabel(page)).toHaveText('3 / 5')

  // Reload: same page, still Sayfa mode.
  await page.waitForTimeout(700)
  await page.reload()
  await expect(page.locator('[data-paged-stage]')).toBeVisible({ timeout: 10_000 })
  await expect(pageLabel(page)).toHaveText('3 / 5')
  expect(errors).toEqual([])
})

test('PDF reader: mode switch keeps the page, mode is remembered, zoom is not', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(5))
  await goToPage(page, 4)
  await expect(pageLabel(page)).toHaveText('4 / 5')
  await setMode(page, 'Kaydırma')
  await expect(page.locator('[data-scroll-stage]')).toBeVisible()
  await page.waitForTimeout(500)
  await expect(pageLabel(page)).toHaveText('4 / 5')
  expect(await page.evaluate(() => localStorage.getItem('akademik-not:pdf-mode'))).toBe('scroll')
  await setMode(page, 'Sayfa')
  await expect(page.locator('[data-paged-stage]')).toBeVisible()
  await expect(pageLabel(page)).toHaveText('4 / 5')

  // Ctrl + zooms in; a page turn and a reload both return to fit.
  await page.getByLabel('PDF okuyucu').focus()
  await page.keyboard.press('Control+=')
  await expect(page.locator('[data-paged-stage]')).toHaveAttribute('data-zoomed', '')
  await page.keyboard.press('Control+0')
  await expect(page.locator('[data-paged-stage]')).not.toHaveAttribute('data-zoomed', '')
  await page.keyboard.press('Control+=')
  await page.getByRole('button', { name: 'Önceki sayfa' }).click()
  await expect(pageLabel(page)).toHaveText('3 / 5')
  await expect(page.locator('[data-paged-stage]')).not.toHaveAttribute('data-zoomed', '')
  expect(errors).toEqual([])
})

test('PDF reader: two-page spread on a wide landscape screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openPdf(page, makePdf(5))
  const stage = page.locator('[data-paged-stage]')
  await expect(stage).toBeVisible({ timeout: 10_000 })
  await expect(stage).toHaveAttribute('data-spread', '')
  // The cover is alone, then pages pair up as 2-3, 4-5.
  await expect(pageLabel(page)).toHaveText('1 / 5')
  await page.getByLabel('PDF okuyucu').focus()
  await page.keyboard.press('ArrowRight')
  await expect(pageLabel(page)).toHaveText('2–3 / 5')
  await page.keyboard.press('ArrowRight')
  await expect(pageLabel(page)).toHaveText('4–5 / 5')
  await page.keyboard.press('ArrowLeft')
  await expect(pageLabel(page)).toHaveText('2–3 / 5')

  // Single page is a switch in "Görünüm" and is remembered.
  await page.getByRole('button', { name: 'Görünüm' }).click()
  await page.getByRole('switch', { name: 'Çift sayfa' }).click()
  await expect(stage).not.toHaveAttribute('data-spread', '')
  expect(await page.evaluate(() => localStorage.getItem('akademik-not:pdf-spread'))).toBe('0')
})
