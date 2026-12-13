import { expect, test, type Page } from '@playwright/test'

async function newNote(page: Page): Promise<void> {
  await page.goto('./')
  await page.getByRole('button', { name: /İlk sayfanı oluştur|Yeni sayfa/ }).first().click()
  await expect(page).toHaveURL(/notes\/./)
  await expect(page.locator('.ProseMirror')).toBeVisible()
}

test.beforeEach(async ({}, info) => {
  // Narrow projects hide the sidebar in a drawer; the block behaviour itself does not depend on width.
  test.skip(!info.project.name.endsWith('landscape'), 'landscape layout only')
})

async function blocks(page: Page): Promise<string[]> {
  return page.locator('.ProseMirror > *').evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()))
}

async function typeThree(page: Page): Promise<void> {
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('Bir')
  await page.keyboard.press('Enter')
  await page.keyboard.type('İki')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Üç')
}

test('Alt+Shift+Up/Down moves the current block, undo restores', async ({ page }) => {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push(e.message))
  await newNote(page)
  await typeThree(page)
  await page.keyboard.press('Alt+Shift+ArrowUp')
  expect(await blocks(page)).toEqual(['Bir', 'Üç', 'İki'])
  await page.keyboard.press('Alt+Shift+ArrowUp')
  expect(await blocks(page)).toEqual(['Üç', 'Bir', 'İki'])
  await page.keyboard.press('Alt+Shift+ArrowDown')
  expect(await blocks(page)).toEqual(['Bir', 'Üç', 'İki'])
  // typing continues in the moved block
  await page.keyboard.type('!')
  expect(await blocks(page)).toEqual(['Bir', 'Üç!', 'İki'])
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect((await blocks(page))[0]).toBe('Üç')
  expect(errs).toEqual([])
})

test('the handle menu moves, duplicates, converts and deletes a block', async ({ page }) => {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push(e.message))
  await newNote(page)
  await typeThree(page)
  const handle = page.locator('[data-block-handle]')
  const p1 = page.locator('.ProseMirror > p').nth(0)
  await p1.hover()
  await expect(handle).toBeVisible()
  await expect(handle).toHaveCSS('opacity', '1')
  // the handle sits in the left gutter, left of the text, and nothing is clipped
  const hb = (await handle.boundingBox())!
  const pb = (await p1.boundingBox())!
  expect(hb.x + hb.width).toBeLessThanOrEqual(pb.x + 1)
  expect(hb.x).toBeGreaterThanOrEqual(0)

  await handle.click()
  const menu = page.getByRole('menu', { name: 'Blok menüsü' })
  await expect(menu.getByRole('menuitem', { name: 'Yukarı taşı' })).toHaveAttribute('aria-disabled', 'true')
  await menu.getByRole('menuitem', { name: 'Aşağı taşı' }).click()
  expect(await blocks(page)).toEqual(['İki', 'Bir', 'Üç'])

  await page.locator('.ProseMirror > p').nth(1).hover()
  await handle.click()
  await menu.getByRole('menuitem', { name: 'Çoğalt' }).click()
  expect(await blocks(page)).toEqual(['İki', 'Bir', 'Bir', 'Üç'])

  await page.locator('.ProseMirror > p').nth(2).hover()
  await handle.click()
  await menu.getByRole('menuitem', { name: 'Başlık 2' }).click()
  await expect(page.locator('.ProseMirror > h2')).toHaveText('Bir')

  await page.locator('.ProseMirror > h2').hover()
  await handle.click()
  await menu.getByRole('menuitem', { name: 'Sil' }).click()
  expect(await blocks(page)).toEqual(['İki', 'Bir', 'Üç'])
  expect(errs).toEqual([])
})

test('dragging the handle moves a block and shows a drop line', async ({ page }) => {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push(e.message))
  await newNote(page)
  await typeThree(page)
  const handle = page.locator('[data-block-handle]')
  await page.locator('.ProseMirror > p').nth(0).hover()
  await expect(handle).toHaveCSS('opacity', '1')
  const hb = (await handle.boundingBox())!
  const last = (await page.locator('.ProseMirror > p').nth(2).boundingBox())!
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
  await page.mouse.down()
  await page.mouse.move(hb.x + hb.width / 2, hb.y + 40, { steps: 4 })
  await page.mouse.move(hb.x + hb.width / 2, last.y + last.height + 6, { steps: 6 })
  await expect(page.locator('[class*="drop"]')).toBeVisible()
  await page.mouse.up()
  expect(await blocks(page)).toEqual(['İki', 'Üç', 'Bir'])
  await expect(page.locator('[class*="drop"]')).toHaveCount(0)
  expect(errs).toEqual([])
})

test('a list item moves inside its list with the keyboard', async ({ page }) => {
  await newNote(page)
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('- a')
  await page.keyboard.press('Enter')
  await page.keyboard.type('b')
  await page.keyboard.press('Alt+Shift+ArrowUp')
  await expect(page.locator('.ProseMirror ul > li')).toHaveText(['b', 'a'])
  // the first item stays put; the list is not thrown around
  await page.keyboard.press('Alt+Shift+ArrowUp')
  await expect(page.locator('.ProseMirror ul > li')).toHaveText(['b', 'a'])
})

test('touch: the handle follows a drawing being edited and drags it', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 640 }, hasTouch: true })
  const page = await ctx.newPage()
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push(e.message))
  await newNote(page)
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('Bir')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/çiz')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Bitti' }).click()
  await page.locator('.ProseMirror > p').last().click()
  await page.keyboard.type('Üç')
  const handle = page.locator('[data-block-handle]')
  const drawing = page.locator('.ProseMirror > .node-drawing')
  await page.getByRole('img', { name: 'Çizim' }).tap()
  await expect(handle).toHaveCSS('opacity', '1')
  const hb = (await handle.boundingBox())!
  const db = (await drawing.boundingBox())!
  expect(Math.abs(hb.y - db.y)).toBeLessThan(8)
  const first = (await page.locator('.ProseMirror > p').first().boundingBox())!
  const cdp = await ctx.newCDPSession(page)
  const send = (type: string, x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
  const from = [hb.x + hb.width / 2, hb.y + hb.height / 2]
  await send('touchStart', from[0], from[1])
  for (let i = 1; i <= 12; i++) await send('touchMove', from[0] + 10, from[1] + ((first.y - 2 - from[1]) * i) / 12)
  await send('touchEnd', from[0] + 10, first.y - 2)
  await expect(page.locator('.ProseMirror > *').first()).toHaveClass(/node-drawing/)
  expect(errs).toEqual([])
  await ctx.close()
})
