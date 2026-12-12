import { expect, test } from '@playwright/test'

test('ayarlar: Google Drive card offers to connect (no popup until tapped)', async ({ page }) => {
  await page.goto('./settings')
  const card = page.getByTestId('drive-card')
  await expect(card.getByRole('heading', { name: 'Google Drive' })).toBeVisible({ timeout: 15_000 })
  await expect(card.getByRole('button', { name: 'Drive’a bağlan' })).toBeVisible()
  await expect(card.getByText('Drive bağlantısı henüz yapılandırılmadı')).toHaveCount(0)
  // Google's script is loaded only on demand.
  expect(await page.locator('script[src*="accounts.google.com/gsi"]').count()).toBe(0)
})
