import { expect, test, type Page } from '@playwright/test'

async function openFreshNote(page: Page): Promise<string> {
  await page.goto('./')
  const id = await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    const n = await d.createNote({ kind: 'free', title: 'Ana sayfa' })
    return n.id
  })
  await page.goto(`./notes/${id}`)
  await expect(page.locator('.ProseMirror')).toBeVisible()
  return id
}

test('/sayfa creates a child, shows a row, opens it with the title focused', async ({ page }) => {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push(e.message))
  const parent = await openFreshNote(page)
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('/sayfa')
  await page.getByRole('option', { name: /Sayfa/ }).first().click()
  await expect(page).not.toHaveURL(new RegExp(parent))
  const childUrl = page.url()
  expect(childUrl).not.toContain(parent)
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toBeFocused()
  await page.getByRole('textbox', { name: 'Başlık' }).fill('Alt konu')
  await expect(page.getByText('Kaydedildi')).toBeVisible()

  await page.goBack()
  const row = page.locator('[data-type="subpage"]')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('Alt konu')
  // the row replaces the "Alt sayfalar" list entry
  await expect(page.getByRole('heading', { name: /Alt sayfalar/ })).toHaveCount(0)

  // Backspace removes only the row; the child note stays.
  await page.locator('.ProseMirror p').last().click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await expect(row).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /Alt sayfalar/ })).toBeVisible()
  expect(errs).toEqual([])
})
