import { expect, test } from '@playwright/test'

test('home: one-tap backup shows its age and downloads a file', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Henüz yedek yok')).toHaveCount(0) // empty library: hidden
  await page.getByRole('main').getByRole('button', { name: /Not/ }).first().click()
  await page.getByRole('dialog').locator('textarea').fill('Yedek testi')
  await page.getByRole('dialog').getByRole('button', { name: 'Kaydet', exact: true }).click()
  await expect(page.getByText('Henüz yedek yok')).toBeVisible()
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Şimdi yedekle' }).click()
  expect((await dl).suggestedFilename()).toMatch(/\.zip$/)
  await expect(page.getByText('Son yedek: bugün')).toBeVisible()
})
