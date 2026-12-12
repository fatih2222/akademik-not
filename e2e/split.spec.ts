import { expect, test } from '@playwright/test'
import { makePdf, openPdf, selectText } from './helpers/pdf'

test('PDF split view: note panel opens and accepts text', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 1280, height: 800 })
  await openPdf(page, makePdf(1), 'deneme.pdf')
  await page.getByRole('button', { name: 'Not paneli', exact: true }).click()
  await page.getByRole('button', { name: /Yeni not/ }).last().click()
  const ed = page.locator('.ProseMirror').last()
  await expect(ed).toBeVisible({ timeout: 10_000 })
  await ed.click()
  await page.keyboard.type('Yan panel notu')
  await page.waitForTimeout(1000)
  await page.goto('./notes')
  await expect(page.getByText('Yan panel notu').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('PDF reader: selecting text and tapping Alıntı quotes into the side note; panel is remembered', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 1280, height: 800 })
  await openPdf(page, makePdf(1), 'deneme.pdf')
  await selectText(page)
  await page.getByRole('button', { name: 'Alıntı', exact: true }).click({ timeout: 10_000 })
  const quote = page.locator('.ProseMirror blockquote[data-page="1"]')
  await expect(quote).toContainText('Sayfa 1', { timeout: 10_000 })
  await page.waitForTimeout(1200)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Not paneli', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.ProseMirror blockquote[data-page="1"]')).toContainText('Sayfa 1', { timeout: 10_000 })
  expect(errors).toEqual([])
})
