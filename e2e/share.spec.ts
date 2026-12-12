import { expect, test } from '@playwright/test'

test('share target: GET fallback opens the composer prefilled', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('./share?title=Baslik&text=Metin&url=https://example.com')
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('textarea')).toHaveValue('Baslik\n\nMetin\n\nhttps://example.com')
  expect(errors).toEqual([])
})

test('share target: empty share shows a calm message', async ({ page }) => {
  await page.goto('./share?id=yok')
  await expect(page.getByText('Paylaşılan içerik bulunamadı')).toBeVisible()
})
