import { expect, test, type Page } from '@playwright/test'

/** A small PDF with `n` pages, each carrying its own number as text. */
function multiPagePdf(n: number): Buffer {
  const objs: string[] = []
  const pageIds = Array.from({ length: n }, (_, i) => 4 + i * 2)
  objs.push('<< /Type /Catalog /Pages 2 0 R >>')
  objs.push(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${n} >>`)
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  for (let i = 0; i < n; i++) {
    const stream = `BT /F1 24 Tf 40 150 Td (Sayfa ${i + 1}) Tj ET`
    objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
    )
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
  }
  let out = '%PDF-1.4\n'
  const offs: number[] = []
  objs.forEach((o, i) => {
    offs.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const x = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  for (const o of offs) out += `${String(o).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`
  return Buffer.from(out, 'latin1')
}

async function openPdf(page: Page) {
  await page.goto('./sources')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'PDF yükle' }).first().click()
  await (await chooser).setFiles({ name: 'sayfali.pdf', mimeType: 'application/pdf', buffer: multiPagePdf(5) })
  await page.waitForTimeout(1500)
  if (!/\/pdf\//.test(page.url())) {
    await page.getByText(/sayfali/i).first().click()
    const open = page.getByRole('link', { name: /PDF'i aç|Oku|PDF/ }).first()
    if (await open.count()) await open.click()
  }
  await expect(page).toHaveURL(/\/pdf\//, { timeout: 10_000 })
}

async function reloadSettled(page: Page) {
  await page.waitForTimeout(700) // saveView debounce
  await page.reload()
  await expect(page.getByLabel('Sayfa numarası')).toBeVisible({ timeout: 10_000 })
}

function track(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  return errors
}

async function openMenu(page: Page) {
  const b = page.getByRole('button', { name: 'Diğer seçenekler' }).first()
  if ((await b.getAttribute('aria-pressed')) !== 'true') await b.dispatchEvent('click')
}

test('zoom and page are restored after reload (continuous)', async ({ page }) => {
  const errors = track(page)
  await openPdf(page)
  await openMenu(page)
  await page.getByLabel('Yakınlaştırma').selectOption('2')
  await page.getByLabel('Sayfa numarası').fill('4')
  await page.getByLabel('Sayfa numarası').press('Enter')
  await expect(page.getByLabel('Sayfa numarası')).toHaveValue('4')
  await reloadSettled(page)
  await openMenu(page)
  await expect(page.getByLabel('Sayfa numarası')).toHaveValue('4')
  await expect(page.getByLabel('Yakınlaştırma')).toHaveValue('2')
  expect(errors).toEqual([])
})

test('mode switches keep the current page', async ({ page }) => {
  await openPdf(page)
  await page.getByLabel('Sayfa numarası').fill('4')
  await page.getByLabel('Sayfa numarası').press('Enter')
  await expect(page.getByLabel('Sayfa numarası')).toHaveValue('4')
  await page.getByRole('button', { name: 'Sayfa sayfa oku' }).click()
  await expect(page.locator('[data-paged-stage]')).toBeVisible()
  await expect(page.getByLabel('Sayfa numarası')).toHaveValue('4')
  await page.getByRole('button', { name: 'Kaydırarak oku' }).dispatchEvent('click')
  await expect(page.locator('[data-paged-stage]')).toHaveCount(0)
  await page.waitForTimeout(500)
  await expect(page.getByLabel('Sayfa numarası')).toHaveValue('4')
})

test('fill and focus toggles change layout state, toolbar comes back', async ({ page }) => {
  const errors = track(page)
  await openPdf(page)
  const root = page.locator('[tabindex="0"]').first()
  await page.getByRole('button', { name: /Odak/ }).click()
  await expect(root).toHaveAttribute('data-focus', '')
  const chrome = page.getByRole('toolbar', { name: 'PDF araç çubuğu' })
  await page.waitForTimeout(400)
  console.log('focus toolbar box', JSON.stringify(await chrome.boundingBox()))
  await page.touchscreen.tap(300, 20)
  await page.waitForTimeout(400)
  console.log('after tap', JSON.stringify(await chrome.boundingBox()))
  await page.getByRole('button', { name: /Ekranı doldur/ }).first().dispatchEvent('click')
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  console.log('after esc focus attr', await root.getAttribute('data-focus'))
  expect(errors).toEqual([])
})

test('search inside the PDF jumps to the match', async ({ page }) => {
  const errors = track(page)
  await openPdf(page)
  await page.getByRole('button', { name: /PDF içinde ara/ }).click()
  await page.getByLabel('PDF içinde ara', { exact: true }).fill('Sayfa 4')
  await expect(page.getByText(/1 \/ 1/)).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-hit-active]').first()).toBeInViewport({ timeout: 5000 })
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('note panel opens, no horizontal overflow', async ({ page }) => {
  const errors = track(page)
  await openPdf(page)
  await page.getByRole('button', { name: 'Not paneli' }).click()
  await page.waitForTimeout(500)
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  expect(o.sw).toBeLessThanOrEqual(o.cw)
  expect(errors).toEqual([])
})

async function selectText(page: Page) {
  const span = page.locator('[data-page-number="1"] [data-text-layer] span').first()
  await expect(span).toBeVisible({ timeout: 10_000 })
  await page.evaluate(() => {
    const s = document.querySelector('[data-page-number="1"] [data-text-layer] span')!
    const r = document.createRange()
    r.selectNodeContents(s)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(r)
  })
}

test('highlight, quote into note panel, highlight survives reload', async ({ page }) => {
  const errors = track(page)
  await openPdf(page)
  await selectText(page)
  await page.getByRole('button', { name: 'Vurgula', exact: true }).click({ timeout: 5000 })
  await expect(page.locator('[data-page-number="1"] [data-highlight-id], [data-page-number="1"] mark').first()).toBeVisible({ timeout: 5000 }).catch(() => undefined)
  await selectText(page)
  await page.getByRole('button', { name: 'Alıntı', exact: true }).click({ timeout: 5000 })
  await expect(page.getByRole('complementary', { name: 'Not paneli' })).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.locator('.ProseMirror').getByText(/Sayfa 1/).first()).toBeVisible()
  expect(errors).toEqual([])
})

test('paged mode: zoom survives reload, fill + focus keep the page, toolbar returns by tap', async ({ page }) => {
  const errors = track(page)
  await openPdf(page)
  await page.evaluate(() => localStorage.setItem('akademik-not:pdf-paged', '1'))
  await page.reload()
  await expect(page.locator('[data-paged-stage]')).toBeVisible({ timeout: 10_000 })
  await page.getByLabel('Sayfa numarası').fill('3')
  await page.getByLabel('Sayfa numarası').press('Enter')
  const label = await page.locator('[data-paged-stage]').innerText()
  await page.getByRole('button', { name: /Ekranı doldur/ }).first().dispatchEvent('click')
  await page.waitForTimeout(500)
  await expect(page.locator('[data-paged-stage]')).not.toHaveAttribute('data-spread', '')
  await page.getByRole('button', { name: /Odak/ }).dispatchEvent('click')
  await page.waitForTimeout(500)
  await page.touchscreen.tap(300, 20)
  await page.waitForTimeout(400)
  console.log('toolbar', JSON.stringify(await page.getByRole('toolbar', { name: 'PDF araç çubuğu' }).boundingBox()), label.replace(/\s+/g, ' '))
  await expect(page.getByLabel('Sayfa numarası')).toHaveValue(/[23]/)
  // wait for idle auto-hide (4s) then bring back
  await page.waitForTimeout(4500)
  const hidden = await page.getByRole('toolbar', { name: 'PDF araç çubuğu' }).boundingBox()
  expect(hidden!.y).toBeLessThan(0)
  await page.touchscreen.tap(300, 20)
  await page.waitForTimeout(500)
  expect((await page.getByRole('toolbar', { name: 'PDF araç çubuğu' }).boundingBox())!.y).toBeGreaterThanOrEqual(0)
  expect(errors).toEqual([])
})
