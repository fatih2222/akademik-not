import { expect, test } from '@playwright/test'

test('composer: auto title and #hashtags become tags', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('./sources')
  await page.getByRole('button', { name: 'Kitap ekle' }).first().click()
  await page.getByRole('dialog').getByRole('textbox', { name: /Başlık/ }).first().fill('Huzur')
  await page.getByRole('button', { name: 'Kaynağı ekle' }).click()
  await page.waitForTimeout(700)
  if (!/sources\/./.test(page.url())) await page.getByText('Huzur').first().click()
  await page.getByRole('main').getByRole('button', { name: /Not/ }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: /Sayfa/ }).fill('120')
  await dialog.locator('textarea').fill('İstanbul bir rüyadır. #şehir #Zaman')
  await dialog.getByRole('button', { name: 'Kaydet', exact: true }).click()
  await expect(page.getByText('Not kaydedildi').first()).toBeVisible()
  await expect(page.getByText('İstanbul bir rüyadır.').first()).toBeVisible()
  await page.goto('./tags/' + encodeURIComponent('şehir'))
  await expect(page.getByText('İstanbul bir rüyadır.').first()).toBeVisible({ timeout: 15_000 })
  await page.goto('./notes')
  await expect(page.getByText('Başlıksız not')).toHaveCount(0)
  expect(errors).toEqual([])
})
