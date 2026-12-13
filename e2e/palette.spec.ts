import { expect, test } from '@playwright/test'

test('command palette: run "Yeni not", save, then find the note', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  const palette = page.getByRole('dialog', { name: 'Komut paleti' })
  await page.keyboard.press('Control+k')
  await expect(palette).toBeVisible()
  await page.keyboard.type('yeni not')
  await page.keyboard.press('Enter')

  const text = 'Paletli deneme notu kozmik'
  await expect(page).toHaveURL(/\/notes\/./)
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.type(text)
  await expect(page.getByText('Kaydedildi')).toBeVisible()

  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox').fill('kozmik')
  await expect(palette.getByRole('option', { name: /kozmik/ }).first()).toBeVisible({ timeout: 15_000 })
})

test('quick switch: G then K opens the library, ? shows shortcuts', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  await page.keyboard.press('g')
  await page.keyboard.press('k')
  await expect(page).toHaveURL(/\/sources$/)
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Klavye kısayolları' })).toBeVisible()
})
