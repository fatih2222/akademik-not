import { expect, test } from '@playwright/test'

test('ayarlar: Google Drive card shows the not-configured state', async ({ page }) => {
  await page.goto('./settings')
  const card = page.getByTestId('drive-card')
  await expect(card.getByRole('heading', { name: 'Google Drive' })).toBeVisible({ timeout: 15_000 })
  await expect(card.getByText('Drive bağlantısı henüz yapılandırılmadı')).toBeVisible()
  await expect(card.getByRole('button')).toHaveCount(0)
})
