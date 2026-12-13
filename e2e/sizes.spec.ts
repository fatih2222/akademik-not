import { expect, test, type Page } from '@playwright/test'
import { makePdf, openPdf } from './helpers/pdf'

// Runs only in the size-* projects: the layout must adapt to the room it gets (no fixed device widths).
const SHOTS = process.env.SIZE_SHOTS ? process.env.SIZE_SHOTS_DIR ?? 'C:/Users/Fatih/AppData/Local/Temp/claude/s/559552418971/scratchpad/ratio' : ''

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  const vp = page.viewportSize()!
  await page.screenshot({ path: `${SHOTS}/T-${vp.width}x${vp.height}-${name}.png` })
}

/** Nothing scrolls sideways, the main nav is reachable and primary buttons are finger-sized (>= 35.5, like magicpad.spec) and on screen. */
async function expectSound(page: Page, name: string, opts: { nav?: boolean } = {}) {
  const vp = page.viewportSize()!
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow, `${name}: horizontal overflow`).toBeLessThanOrEqual(0)
  if (opts.nav !== false) {
    const nav = page.getByRole('navigation', { name: 'Ana gezinti' })
    await expect(nav, `${name}: nav`).toBeVisible()
    const more = nav.getByRole('button', { name: 'Daha fazla' })
    if ((await more.count()) && (await more.getAttribute('aria-expanded')) === 'false') await more.click()
    await expect(nav.getByRole('link', { name: 'Kitaplık' }).first()).toBeVisible()
  }
  const bad = await page.evaluate((w) => {
    const out: string[] = []
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('button[class*="primary"], a[class*="primary"]'))) {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue
      const label = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? el.tagName
      if (r.height < 35.5 || r.width < 35.5) out.push(`${label} small ${Math.round(r.width)}x${Math.round(r.height)}`)
      if (r.left < -1 || r.right > w + 1) out.push(`${label} outside ${Math.round(r.left)}-${Math.round(r.right)}`)
    }
    return out
  }, vp.width)
  expect(bad, `${name}: primary buttons`).toEqual([])
}

test('shell and pages fit the available room', async ({ page }) => {
  // A book with a PDF (also lands in the reader first).
  await openPdf(page, makePdf(6, true), 'olcu.pdf')
  await expect(page.locator('main')).toBeVisible()

  await page.goto('./')
  await expect(page.getByRole('main')).toBeVisible()
  await expectSound(page, 'home')
  await shot(page, 'home')

  await page.goto('./sources')
  await expect(page.getByRole('heading', { level: 1, name: 'Kitaplık' })).toBeVisible()
  await expectSound(page, 'library')
  await shot(page, 'library')

  // Book page: open the first book.
  await page.locator('main a[href*="/sources/"]').first().click()
  await expect(page).toHaveURL(/\/sources\/./)
  await expect(page.getByRole('main')).toBeVisible()
  await expectSound(page, 'book')
  await shot(page, 'book')

  // Note page: a new note with some text.
  await page.goto('./')
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await expect(page).toHaveURL(/\/notes\/./)
  await expect(page.locator('.ProseMirror')).toBeVisible()
  await page.getByRole('textbox', { name: 'Başlık' }).fill('Ölçü denemesi')
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('Bu satır ekran genişliğine göre akmalı. '.repeat(8))
  await expectSound(page, 'note')
  await shot(page, 'note')

  await page.goto('./notes')
  await expect(page.getByRole('main')).toBeVisible()
  await expectSound(page, 'notes')
  await shot(page, 'notes')

  await page.goto('./search')
  await expect(page.getByRole('main')).toBeVisible()
  await expectSound(page, 'search')
  await shot(page, 'search')

  await page.goto('./settings')
  await expect(page.getByRole('main')).toBeVisible()
  await expectSound(page, 'settings')
  await shot(page, 'settings')
})

test('the PDF reader with the note panel fits', async ({ page }) => {
  await openPdf(page, makePdf(6, true), 'panel.pdf')
  await page.getByRole('button', { name: 'Not paneli', exact: true }).click()
  await expect(page.getByRole('complementary', { name: 'Not paneli' })).toBeVisible()
  await page.waitForTimeout(500)
  await expectSound(page, 'reader', { nav: false })
  await shot(page, 'reader-panel')
})
