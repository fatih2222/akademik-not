import { expect, test, type Page } from '@playwright/test'
import { makePdf, openPdf, selectText, trackErrors } from './helpers/pdf'

/** Plan A: the reader's note panel (narrow layout, sub-notes, resize mode). Landscape only. */
const SHOTS = process.env.PANEL_SHOTS ?? ''
const FRACTION_KEY = 'akademik-not:reader-panel-fraction'
const LEGACY_KEY = 'akademik-not:reader-panel-width'

const panel = (page: Page) => page.getByRole('complementary', { name: 'Not paneli' })
const handle = (page: Page) => page.getByRole('separator', { name: 'Panel genişliği' })
const panelWidth = async (page: Page) => Math.round((await panel(page).boundingBox())!.width)
const splitWidth = async (page: Page) => Math.round((await page.locator('[data-split-root]').boundingBox())!.width)
/** The panel width is stored as a share of the container, so pixels are compared within a pixel or two. */
const near = (want: number, tol = 2) => (got: number) => Math.abs(got - want) <= tol

async function openPanel(page: Page) {
  await page.getByRole('button', { name: 'Not paneli', exact: true }).click()
  await expect(panel(page)).toBeVisible()
}

async function newNote(page: Page, title: string) {
  await panel(page).getByRole('button', { name: 'Yeni not' }).click()
  await fillTitle(page, title)
}

/** The new note replaces the editor a moment after the click: wait for its empty title before typing. */
async function fillTitle(page: Page, title: string) {
  const box = page.getByRole('textbox', { name: 'Not başlığı' })
  await expect(box).toHaveValue('')
  await box.fill(title)
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

/** Nothing in the panel is clipped by its edge, nothing scrolls sideways, buttons are finger-sized. */
async function expectPanelClean(page: Page) {
  const box = (await panel(page).boundingBox())!
  const bad = await panel(page).evaluate((el) => {
    const r = el.getBoundingClientRect()
    const out: string[] = []
    for (const b of Array.from(el.querySelectorAll<HTMLElement>('button, input, textarea, [role="toolbar"]'))) {
      const c = b.getBoundingClientRect()
      if (c.width === 0 || c.height === 0) continue
      if (c.left < r.left - 1 || c.right > r.right + 1) out.push(`${b.getAttribute('aria-label') ?? b.tagName} outside (${Math.round(c.left)}-${Math.round(c.right)} vs ${Math.round(r.left)}-${Math.round(r.right)})`)
      if (b.tagName === 'BUTTON' && (c.width < 31.5 || c.height < 31.5)) out.push(`${b.getAttribute('aria-label') ?? b.textContent} small ${Math.round(c.width)}x${Math.round(c.height)}`)
    }
    const body = el.querySelector<HTMLElement>('[class*="body"]')
    if (body && body.scrollWidth > body.clientWidth + 1) out.push('body scrolls sideways')
    return out
  })
  expect(bad, `panel ${Math.round(box.width)}px`).toEqual([])
}

test.beforeEach(async ({}, info) => {
  test.skip(!info.project.name.endsWith('landscape'), 'landscape layout only')
})

test('panel: one-row header, long titles wrap, sub-notes and the tree picker', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(8, true), 'senaryo.pdf')
  await openPanel(page)
  // The default layout is unchanged: no resize handle until the button is pressed.
  await expect(handle(page)).toHaveCount(0)

  await newNote(page, 'Tanzimat dönemi ve Osmanlı Devleti’nde Batılılaşma hareketlerinin toplumsal etkileri üzerine uzun bir başlık')
  const title = page.getByRole('textbox', { name: 'Not başlığı' })
  const h = (await title.boundingBox())!.height
  expect(h).toBeGreaterThan(40) // wrapped onto more lines, not cut off
  await expectPanelClean(page)

  // Header controls sit on one row.
  const ys = await Promise.all(['Yeni not', 'Paneli boyutlandır', 'Not menüsü', 'Not panelini kapat'].map(async (n) => (await panel(page).getByRole('button', { name: n }).boundingBox())!.y))
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(6)

  // "+" menu: sub-note under the open note, on the page being read.
  await panel(page).getByRole('button', { name: 'Yeni not' }).click()
  await page.getByRole('menuitem', { name: /altına alt not/ }).click()
  await fillTitle(page, 'Alt not bir')
  await expect(panel(page).getByText('Üst not:')).toContainText('Tanzimat dönemi')
  await expect(panel(page).getByText('s. 1', { exact: true })).toBeVisible()

  // Ctrl+Enter inside the panel: another sub-note, of the open one; Ctrl+Shift+Enter: top level.
  await page.getByRole('textbox', { name: 'Not başlığı' }).press('Control+Enter')
  await fillTitle(page, 'Alt alt not')
  await expect(panel(page).getByText('Üst not:')).toContainText('Alt not bir')
  await page.getByRole('textbox', { name: 'Not başlığı' }).press('Control+Shift+Enter')
  await fillTitle(page, 'İkinci konu')
  await expect(panel(page).getByText('Üst not:')).toHaveCount(0)

  // The picker shows the tree: sub-notes indented under their parent.
  await panel(page).getByRole('button', { name: 'Not seç' }).click()
  const opts = page.getByRole('option')
  await expect(opts).toHaveCount(4)
  const pads = await opts.evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).paddingLeft)))
  expect(pads[1]).toBeGreaterThan(pads[0])
  expect(pads[2]).toBeGreaterThan(pads[1])
  expect(pads[3]).toBe(pads[0])
  await shot(page, 'picker')
  await opts.nth(1).click()
  await expect(page.getByRole('textbox', { name: 'Not başlığı' })).toHaveValue('Alt not bir')

  // Properties line: page range edited in place (Enter saves, Esc cancels), no "Sayfa aralığı…" in the ⋯ menu.
  await panel(page).getByRole('button', { name: 'Not menüsü' }).click()
  await expect(page.getByRole('menuitem', { name: 'Sayfa aralığı…' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await panel(page).getByRole('button', { name: 'Sayfa ekle' }).or(panel(page).getByRole('button', { name: /^s\. / })).click()
  const range = panel(page).getByRole('textbox', { name: 'Sayfa' })
  await expect(range).toBeFocused()
  await range.fill('s. 7')
  await range.press('Escape')
  await expect(range).toHaveCount(0)
  await panel(page).getByRole('button', { name: /^s\. |Sayfa ekle/ }).click()
  await panel(page).getByRole('textbox', { name: 'Sayfa' }).fill('s. 3–5')
  await panel(page).getByRole('textbox', { name: 'Sayfa' }).press('Enter')
  await expect(panel(page).getByRole('button', { name: 's. 3–5' })).toBeVisible()
  await expectPanelClean(page)
  expect(errors).toEqual([])
})

test('a highlight made while a note is open becomes its sub-note, with one notice', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(4, true), 'vurgu.pdf')
  await openPanel(page)
  await newNote(page, 'Ana konu')
  await selectText(page)
  await page.getByRole('button', { name: 'Vurgula', exact: true }).click({ timeout: 10_000 })
  await expect(page.getByText('Vurgu nota eklendi')).toBeVisible()
  await shot(page, 'toast-after-highlight')
  await expect(page.getByText('Alıntı notu oluşturuldu')).toHaveCount(0)
  await expect(page.getByText('Vurgu eklendi', { exact: true })).toHaveCount(0)
  await panel(page).getByRole('button', { name: 'Not seç' }).click()
  const group = page.getByRole('group', { name: 'Vurgular' })
  await expect(group.getByRole('option')).toHaveCount(1)
  await group.getByRole('option').click()
  await expect(panel(page).getByText('Üst not:')).toContainText('Ana konu')

  // Turn the option off: the next highlight stays top level.
  await panel(page).getByRole('button', { name: 'Not menüsü' }).click()
  await page.getByRole('menuitem', { name: /Vurguları açık notun altına ekle/ }).click()
  await page.waitForTimeout(1000)
  await selectText(page)
  await page.getByRole('button', { name: 'Vurgula', exact: true }).click()
  await expect(page.getByText('Vurgu eklendi ve not olarak kaydedildi.')).toBeVisible()
  expect(errors).toEqual([])
})

test('resize mode: handle only while pressed, keyboard and drag, remembered, Sıfırla restores the default', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(6, true), 'boyut.pdf')
  await openPanel(page)
  await newNote(page, 'Boyut denemesi')
  const stage = page.locator('[data-paged-stage]')
  await page.waitForTimeout(400)
  const defaultWidth = await panelWidth(page)
  const spreadH = (await page.locator('[data-page-number="1"]').boundingBox())!.height

  await expect(handle(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Paneli boyutlandır' }).click()
  await expect(handle(page)).toBeVisible()
  await expect(page.getByText('Sürükleyerek genişliği ayarlayın')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sıfırla' })).toBeDisabled()
  await shot(page, 'resize-mode-default')

  // Keyboard: Right narrows by 16px, Shift+Right by 64px, Left widens; clamped at the minimum share.
  await handle(page).focus()
  await page.keyboard.press('ArrowRight')
  const cw = await splitWidth(page)
  const minPx = Math.max(cw * 0.2, 240)
  await expect.poll(async () => near(defaultWidth - 16)(await panelWidth(page))).toBe(true)
  await page.keyboard.press('Shift+ArrowRight')
  await expect.poll(async () => near(Math.max(defaultWidth - 80, minPx))(await panelWidth(page))).toBe(true)
  await expect(page.getByRole('button', { name: 'Sıfırla' })).toBeEnabled()
  for (let i = 0; i < 20; i++) await page.keyboard.press('Shift+ArrowRight')
  await expect.poll(async () => near(minPx)(await panelWidth(page))).toBe(true)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => near(minPx + 16)(await panelWidth(page))).toBe(true)
  await page.keyboard.press('Shift+ArrowRight')
  await expect.poll(async () => near(minPx)(await panelWidth(page))).toBe(true)

  // Drag: the pointer position is the panel's left edge.
  const hb = (await handle(page).boundingBox())!
  const vw = page.viewportSize()!.width
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
  await page.mouse.down()
  await page.mouse.move(vw - 330, hb.y + 200, { steps: 6 })
  await page.mouse.up()
  const dragged = await panelWidth(page)
  expect(Math.abs(dragged - 330)).toBeLessThan(6)

  // The reading area refits (the spread is allowed to shrink now) and stays inside the screen.
  await page.waitForTimeout(300)
  const pageBox = (await page.locator('[data-page-number="1"]').boundingBox())!
  const area = (await stage.boundingBox())!
  expect(pageBox.x + pageBox.width).toBeLessThanOrEqual(area.x + area.width + 1)
  expect(pageBox.height).toBeLessThanOrEqual(spreadH + 2)

  // Bitti leaves the mode; the width stays and survives a reload.
  await page.getByRole('button', { name: 'Bitti' }).click()
  await expect(handle(page)).toHaveCount(0)
  const stored = await page.evaluate((k) => Number(localStorage.getItem(k)), FRACTION_KEY)
  expect(Math.abs(stored * cw - dragged)).toBeLessThan(2)
  await page.reload()
  await expect(panel(page)).toBeVisible()
  await expect.poll(async () => near(dragged)(await panelWidth(page))).toBe(true)

  // Esc also leaves the mode; Sıfırla brings back the default layout and forgets the setting.
  await page.getByRole('button', { name: 'Paneli boyutlandır' }).click()
  await handle(page).focus()
  await page.keyboard.press('Escape')
  await expect(handle(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Paneli boyutlandır' }).click()
  await page.getByRole('button', { name: 'Sıfırla' }).click()
  await expect.poll(async () => near(defaultWidth)(await panelWidth(page))).toBe(true)
  expect(await page.evaluate((k) => localStorage.getItem(k), FRACTION_KEY)).toBeNull()
  await shot(page, 'resize-mode-after-reset')
  await page.getByRole('button', { name: 'Bitti' }).click()
  expect(errors).toEqual([])
})

for (const w of [240, 290, 340]) {
  test(`panel at ${w}px: nothing clipped, buttons finger-sized, "/" menu stays inside`, async ({ page }) => {
    const errors = trackErrors(page)
    await openPdf(page, makePdf(4, true), `dar-${w}.pdf`)
    await page.evaluate(([k, v]) => localStorage.setItem(k, String(v)), [LEGACY_KEY, w] as const)
    await page.reload()
    await openPanel(page).catch(() => undefined)
    await expect(panel(page)).toBeVisible()
    await expect.poll(async () => near(Math.max(w, (await splitWidth(page)) * 0.2), 3)(await panelWidth(page))).toBe(true)
    await newNote(page, 'Bölüm 2 — Osmanlı’da Batılılaşma ve modernleşme')
    const ed = page.locator('[data-note-panel] .ProseMirror')
    await ed.click()
    await page.keyboard.type('Birinci paragraf. ')
    await expectPanelClean(page)
    await shot(page, `panel-${w}`)

    // "/" menu: inside the panel, no wider than it.
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    const menu = page.getByRole('listbox', { name: 'Komutlar' })
    await expect(menu).toBeVisible()
    const mb = (await menu.boundingBox())!
    const pb = (await panel(page).boundingBox())!
    expect(mb.x).toBeGreaterThanOrEqual(pb.x - 1)
    expect(mb.x + mb.width).toBeLessThanOrEqual(pb.x + pb.width + 1)
    await shot(page, `panel-${w}-slash`)
    await page.keyboard.press('Escape')

    // Resize mode look at this width.
    await page.getByRole('button', { name: 'Paneli boyutlandır' }).click()
    await expectPanelClean(page)
    await shot(page, `panel-${w}-resize-mode`)
    await page.getByRole('button', { name: 'Sıfırla' }).click()
    await page.waitForTimeout(300)
    await shot(page, `panel-${w}-after-reset`)
    expect(errors).toEqual([])
  })
}

test('an old pixel width becomes a fraction of the container once', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(6, true), 'eski.pdf')
  await page.evaluate((k) => localStorage.setItem(k, '420'), LEGACY_KEY)
  await page.reload()
  await openPanel(page)
  const cw = await splitWidth(page)
  await expect.poll(async () => near(Math.min(420, cw * 0.65), 3)(await panelWidth(page))).toBe(true)
  expect(await page.evaluate((k) => localStorage.getItem(k), LEGACY_KEY)).toBeNull()
  expect(Number(await page.evaluate((k) => localStorage.getItem(k), FRACTION_KEY))).toBeGreaterThan(0.2)
  expect(errors).toEqual([])
})

test('tapping a highlight opens its note in the panel instead of leaving the book', async ({ page }) => {
  const errors = trackErrors(page)
  await openPdf(page, makePdf(4, true), 'vurgu-dokun-deneme.pdf')
  await selectText(page, 1)
  await page.getByRole('toolbar', { name: 'Seçim' }).getByRole('button', { name: 'Vurgula' }).click()
  await expect(page.getByRole('complementary', { name: 'Not paneli' })).toHaveCount(0)
  await page.evaluate(() => window.getSelection()?.removeAllRanges())
  await expect(page.getByText('Vurgu eklendi')).toBeVisible()
  await expect(page.getByText('Vurgu eklendi')).toHaveCount(0, { timeout: 15_000 }) // the toast covers the page top
  const box = (await page.locator('[data-page-number="1"] [data-text-layer] span').first().boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.getByRole('complementary', { name: 'Not paneli' })).toBeVisible()
  await expect(page.getByLabel('Not başlığı')).toHaveValue(/Sayfa 1/)
  expect(new URL(page.url()).pathname).toMatch(/\/pdf\//)
  expect(errors).toEqual([])
})

test('portrait: the note panel is a full-width bottom sheet', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 1200 })
  await openPdf(page, makePdf(4, true), 'dikey-panel-deneme.pdf')
  await page.getByRole('button', { name: 'Not paneli', exact: true }).click()
  await expect(panel(page)).toBeVisible()
  const b = (await panel(page).boundingBox())!
  expect(b.x).toBeLessThanOrEqual(1)
  expect(Math.round(b.width)).toBeGreaterThanOrEqual(page.viewportSize()!.width - 1)
})
