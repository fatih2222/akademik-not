import { expect, test } from '@playwright/test'

test('new note opens the editor with the service worker active', async ({ page }) => {
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.getByRole('button', { name: /Yeni not/ }).first().click()
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 15_000 })
})

test('text typed right before an abrupt reload is not lost', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: /Yeni not/ }).first().click()
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('Tablet testi')
  await page.goto('./notes') // no wait: the debounced write has not run yet
  await expect(page.getByText('Tablet testi').first()).toBeVisible({ timeout: 10_000 })
})

test('library, search, settings and trash pages load', async ({ page }) => {
  for (const [path, heading] of [
    ['sources', 'Kitaplık'],
    ['search', 'Ara'],
    ['settings', 'Ayarlar'],
    ['trash', 'Çöp Kutusu'],
  ] as const) {
    await page.goto(`./${path}`)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible({ timeout: 15_000 })
  }
})
