import { expect, test } from '@playwright/test'

test('share target: GET fallback opens a new page prefilled', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('./share?title=Baslik&text=Metin&url=https://example.com')
  await expect(page).toHaveURL(/\/notes\/./)
  await expect(page.locator('.ProseMirror')).toContainText('Metin')
  await expect(page.locator('.ProseMirror')).toContainText('https://example.com')
  expect(errors).toEqual([])
})

test('share target: empty share shows a calm message', async ({ page }) => {
  await page.goto('./share?id=yok')
  await expect(page.getByText('Paylaşılan içerik bulunamadı')).toBeVisible()
})
