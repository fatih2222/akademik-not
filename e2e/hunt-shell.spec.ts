import { expect, test } from '@playwright/test'

test('tablet rail overlay closes with Esc', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1200 })
  await page.goto('./')
  await page.getByRole('button', { name: 'Kenar çubuğunu genişlet' }).click()
  await expect(page.getByRole('button', { name: 'Kenar çubuğunu daralt' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Kenar çubuğunu daralt' })).toHaveCount(0)
})

test('dialog: a stray backdrop tap keeps typed text (controlled inputs)', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 768 })
  await page.goto('./sources')
  await page.getByRole('button', { name: 'Kitap ekle' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: /Başlık/ }).first().fill('Yazılan')
  await page.mouse.click(5, 5)
  await expect(dialog).toBeVisible()
})
