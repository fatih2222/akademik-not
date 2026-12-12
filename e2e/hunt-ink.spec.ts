import { expect, test, type Page } from '@playwright/test'
import { makePdf, openPdf, trackErrors } from './helpers/pdf'

const layer = (page: Page, n = 1) => page.locator(`[data-page-number="${n}"] [data-ink-layer]`)

/** Draws a stroke across the page with the mouse (Kalem mode treats the mouse like a pen). */
async function stroke(page: Page, fromY: number, toY: number) {
  const box = (await layer(page).boundingBox())!
  const x0 = box.x + box.width * 0.2
  const x1 = box.x + box.width * 0.8
  await page.mouse.move(x0, box.y + box.height * fromY)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(x0 + ((x1 - x0) * i) / 8, box.y + box.height * (fromY + ((toY - fromY) * i) / 8))
  }
  await page.mouse.up()
}

test('pen ink: draw, erase, undo, survives a reload', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(3, true), 'kalem.pdf')
  await expect(page.locator('[data-page-number="1"]')).toBeVisible({ timeout: 10_000 })
  await expect(layer(page)).toHaveAttribute('data-ink-strokes', '0')

  // Kalem off: the overlay does not capture input.
  await expect(layer(page)).not.toHaveAttribute('data-ink-active', '')
  await page.getByRole('button', { name: 'Kalem', exact: true }).first().click()
  await expect(page.getByRole('toolbar', { name: 'Kalem araçları' })).toBeVisible()
  await expect(layer(page)).toHaveAttribute('data-ink-active', '')

  await stroke(page, 0.3, 0.35)
  await expect(layer(page)).toHaveAttribute('data-ink-strokes', '1')
  await page.getByRole('button', { name: 'Fosforlu', exact: true }).click()
  await stroke(page, 0.6, 0.6)
  await expect(layer(page)).toHaveAttribute('data-ink-strokes', '2')

  // The canvas really has ink on it.
  const inked = await layer(page).locator('canvas').first().evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true
    return false
  })
  expect(inked).toBe(true)

  // Silgi removes the touched stroke; Geri al brings it back.
  await page.getByRole('button', { name: 'Silgi', exact: true }).click()
  await stroke(page, 0.6, 0.6)
  await expect(layer(page)).toHaveAttribute('data-ink-strokes', '1')
  await page.getByRole('button', { name: 'Geri al', exact: true }).click()
  await expect(layer(page)).toHaveAttribute('data-ink-strokes', '2')

  // Saved (debounced) -> still there after a reload, without turning Kalem back on.
  await page.waitForTimeout(700)
  await page.reload()
  await expect(layer(page)).toHaveAttribute('data-ink-strokes', '2', { timeout: 10_000 })
  await expect(layer(page)).not.toHaveAttribute('data-ink-active', '')

  // Closing the toolbar leaves Kalem mode.
  await page.getByRole('button', { name: 'Kalem', exact: true }).first().click()
  await page.getByRole('button', { name: 'Kalemi kapat' }).click()
  await expect(page.getByRole('toolbar', { name: 'Kalem araçları' })).toHaveCount(0)
  expect(errors).toEqual([])
})
