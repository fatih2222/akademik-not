import { expect, test } from '@playwright/test'
import { makePdf, openPdf, selectText, trackErrors } from './helpers/pdf'

test('book page lists highlights, filters, jumps to the page and copies Markdown', async ({ page, context }) => {
  const errors = trackErrors(page)
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined)
  await openPdf(page, makePdf(3), 'vurgulu.pdf')
  await selectText(page, 1)
  await page.getByRole('button', { name: 'Vurgula', exact: true }).click({ timeout: 5000 })
  await expect(page.getByText('Vurgu eklendi').first()).toBeVisible()

  await page.getByRole('link', { name: 'Kaynak sayfası' }).click()
  await expect(page).toHaveURL(/\/sources\//)
  const heading = page.getByRole('heading', { name: /^Vurgular \(1\)$/ })
  await expect(heading).toBeVisible({ timeout: 10_000 })
  const item = page.locator('[data-highlight-item]')
  await expect(item).toHaveCount(1)
  await expect(item.getByText(/Sayfa 1/)).toBeVisible()

  await page.getByLabel('Vurgularda ara').fill('zzzyok')
  await expect(page.getByText('Süzgece uyan vurgu yok.')).toBeVisible()
  await page.getByLabel('Vurgularda ara').fill('sayfa')
  await expect(item).toHaveCount(1)

  await page.getByRole('button', { name: 'Dışa aktar' }).last().click()
  await page.getByRole('menuitem', { name: 'Markdown olarak kopyala' }).click()
  await expect(page.getByText('Vurgular Markdown olarak panoya kopyalandı.')).toBeVisible()

  await item.locator('a').first().click()
  await expect(page).toHaveURL(/\/pdf\/.*page=1/)
  expect(errors).toEqual([])
})
