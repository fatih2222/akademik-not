import { expect, test } from '@playwright/test'

// Runs only in the magicpad-* projects (landscape 1200x768, portrait 768x1200).
const PAGES = ['', 'sources', 'notes', 'search', 'settings', 'trash']

test('no horizontal scroll on the main pages', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(`./${path}`)
    await expect(page.getByRole('main')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(overflow, `/${path}`).toBe(false)
  }
})

test('navigation is visible and primary items are finger-sized', async ({ page }) => {
  await page.goto('./')
  const nav = page.getByRole('navigation', { name: 'Ana gezinti' })
  await expect(nav).toBeVisible()
  // Never the phone layout on this device.
  await expect(page.getByRole('navigation', { name: 'Alt gezinti' })).toBeHidden()
  const more = nav.getByRole('button', { name: 'Daha fazla' })
  if ((await more.count()) && (await more.getAttribute('aria-expanded')) === 'false') await more.click()
  for (const name of ['Kitaplık', 'Tüm notlar']) {
    const link = nav.getByRole('link', { name }).first()
    await expect(link).toBeVisible()
    const box = await link.boundingBox()
    expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(35.5)
    expect(box?.width ?? 0, name).toBeGreaterThanOrEqual(35.5)
  }
  await nav.getByRole('link', { name: 'Kitaplık' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Kitaplık' })).toBeVisible()
})

test('layout: full sidebar in landscape, icon rail in portrait', async ({ page }, info) => {
  await page.goto('./')
  const sidebarWidth = await page.locator('aside').first().evaluate((el) => el.getBoundingClientRect().width)
  if (info.project.name.endsWith('landscape')) {
    expect(sidebarWidth).toBeGreaterThan(200)
    const main = await page.getByRole('main').evaluate((el) => el.getBoundingClientRect().width)
    expect(main).toBeGreaterThan(800)
  } else {
    expect(sidebarWidth).toBeLessThan(120)
    await expect(page.getByRole('button', { name: 'Menüyü aç' })).toBeHidden()
  }
})

test('viewport allows the keyboard to resize content', async ({ page }) => {
  await page.goto('./')
  const content = await page.locator('meta[name="viewport"]').getAttribute('content')
  expect(content).toContain('interactive-widget=resizes-content')
})
