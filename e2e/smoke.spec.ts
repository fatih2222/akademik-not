import { expect, test } from '@playwright/test'

test('new note opens the editor with the service worker active', async ({ page }) => {
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await page.getByRole('button', { name: 'Tam ekranda aç' }).click()
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 15_000 })
})

test('text typed right before an abrupt reload is not lost', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await page.getByRole('button', { name: 'Tam ekranda aç' }).click()
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('Tablet testi')
  await page.goto('./notes') // no wait: the debounced write has not run yet
  await expect(page.getByRole('main').getByText('Tablet testi').first()).toBeVisible({ timeout: 10_000 })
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

test.describe('shell layout', () => {
  test('portrait tablet: bottom bar, drawer opens and closes', async ({ page }) => {
    await page.setViewportSize({ width: 720, height: 1280 })
    await page.goto('./')
    const bar = page.getByRole('navigation', { name: 'Alt gezinti' })
    await expect(bar.getByRole('link', { name: 'Kitaplık' })).toBeVisible()
    await expect(bar.getByRole('button', { name: 'Not ekle' })).toBeVisible()
    const menu = bar.getByRole('button', { name: 'Menü' })
    await expect(menu).toBeVisible()
    await menu.click()
    const nav = page.getByRole('navigation', { name: 'Ana gezinti' })
    await expect(nav).toBeVisible()
    await page.getByRole('button', { name: 'Menüyü kapat' }).click()
    await expect(nav).toBeHidden()
    await menu.click()
    await expect(nav).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(nav).toBeHidden()
  })

  test('800px wide: icon rail, no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 1280 })
    await page.goto('./')
    await expect(page.getByRole('navigation', { name: 'Ana gezinti' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Menüyü aç' })).toBeHidden()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(overflow).toBe(false)
  })
})
