import { expect, test } from '@playwright/test'

test('home: one-tap backup shows its age and downloads a file', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Henüz yedek yok')).toHaveCount(0) // empty library: hidden
  await page.getByRole('main').getByRole('button', { name: /Not/ }).first().click()
  await expect(page).toHaveURL(/\/notes\/./)
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Yedek testi')
  await expect(page.getByText('Kaydedildi')).toBeVisible()
  await page.goto('./')
  await expect(page.getByText('Henüz yedek yok')).toBeVisible()
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Şimdi yedekle' }).click()
  expect((await dl).suggestedFilename()).toMatch(/\.zip$/)
  await expect(page.getByText('Son yedek: bugün')).toBeVisible()
})
