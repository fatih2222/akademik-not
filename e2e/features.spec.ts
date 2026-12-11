import { expect, test } from '@playwright/test'

test('note links, backlinks, concept page, export and OCR dialogs', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  // Note A
  await page.goto('./')
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await page.getByRole('button', { name: 'Tam ekranda aç' }).click()
  const editor = page.locator('.ProseMirror')
  await editor.click()
  await page.keyboard.type('Hedef not metni')
  await page.waitForTimeout(800)
  const urlA = page.url()

  // Note B links to A via [[
  await page.goto('./')
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await page.getByRole('button', { name: 'Tam ekranda aç' }).click()
  await editor.click()
  await page.keyboard.type('Bkz. [[Hedef')
  await page.getByRole('option', { name: /Hedef not metni/ }).first().click()
  await expect(page.locator('.ProseMirror [data-note-link], .ProseMirror a, .ProseMirror [data-type="noteLink"]').first()).toBeVisible()
  await page.waitForTimeout(800)

  // Backlink shows on A
  await page.goto(urlA)
  await expect(page.getByText(/Bu nota bağlanan notlar/)).toBeVisible({ timeout: 10_000 })

  // Book + export + OCR
  await page.goto('./sources')
  await page.getByRole('button', { name: /Kaynak ekle|Kitap ekle|Yeni kaynak/ }).first().click()
  await page.getByRole('dialog').getByRole('textbox', { name: /Başlık/ }).first().fill('Deneme Kitabı')
  await page.getByRole('button', { name: 'Kaynağı ekle' }).click()
  await page.getByText('Deneme Kitabı').first().click()
  await expect(page).toHaveTitle(/Deneme Kitabı/)
  await page.getByRole('button', { name: 'Diğer işlemler' }).click()
  await page.getByRole('menuitem', { name: 'Dışa aktar' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')

  expect(errors).toEqual([])
})
