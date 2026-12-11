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

/** Dispatches a touch-like pointer drag on the paged stage. */
async function swipe(page: Page, dx: number, dy = 0) {
  await page.evaluate(
    ([ddx, ddy]) => {
      const stage = document.querySelector('[data-paged-stage]') as HTMLElement
      const r = stage.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      const opts = { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true }
      stage.dispatchEvent(new PointerEvent('pointerdown', { ...opts, clientX: x, clientY: y }))
      stage.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: x + ddx / 2, clientY: y + ddy / 2 }))
      stage.dispatchEvent(new PointerEvent('pointerup', { ...opts, clientX: x + ddx, clientY: y + ddy }))
    },
    [dx, dy],
  )
}

test('PDF paged mode: toggle, keys, swipe, edge taps, persistence', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await openPdf(page)

  const toggle = page.getByRole('button', { name: 'Sayfa sayfa oku' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await toggle.click()
  await expect(page.getByRole('button', { name: 'Kaydırarak oku' })).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => localStorage.getItem('akademik-not:pdf-paged'))).toBe('1')

  const stage = page.locator('[data-paged-stage]')
  await expect(stage).toBeVisible()
  await expect(stage.getByText('1 / 5')).toBeVisible()

  // Keyboard
  await page.locator('[tabindex="0"]').first().focus()
  await page.keyboard.press('ArrowRight')
  await expect(stage.getByText('2 / 5')).toBeVisible()
  await page.keyboard.press('PageDown')
  await expect(stage.getByText('3 / 5')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(stage.getByText('2 / 5')).toBeVisible()

  // Swipe: left = next, right = previous; short or diagonal drags do nothing.
  await swipe(page, -120)
  await expect(stage.getByText('3 / 5')).toBeVisible()
  await swipe(page, 120)
  await expect(stage.getByText('2 / 5')).toBeVisible()
  await swipe(page, -40)
  await swipe(page, -120, 120)
  await expect(stage.getByText('2 / 5')).toBeVisible()

  // Edge tap (right ~18%) turns the page.
  const box = (await stage.boundingBox())!
  await page.touchscreen.tap(box.x + box.width - 8, box.y + box.height / 2)
  await expect(stage.getByText('3 / 5')).toBeVisible()

  // Reload: still paged, same page remembered.
  await page.waitForTimeout(700)
  await page.reload()
  await expect(page.locator('[data-paged-stage]')).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('[data-paged-stage]').getByText('3 / 5')).toBeVisible()

  // Back to continuous scroll keeps the page.
  // The toolbar auto-hides while reading in paged mode: dispatch the click directly.
  await page.getByRole('button', { name: 'Kaydırarak oku' }).dispatchEvent('click')
  await expect(page.locator('[data-paged-stage]')).toHaveCount(0)
  await expect(page.getByLabel('Sayfa numarası')).toHaveValue('3')
  expect(errors).toEqual([])
})

test('PDF paged mode: two-page spread on a wide landscape screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openPdf(page)
  await page.evaluate(() => localStorage.setItem('akademik-not:pdf-paged', '1'))
  await page.reload()
  const stage = page.locator('[data-paged-stage]')
  await expect(stage).toBeVisible({ timeout: 10_000 })
  await expect(stage).toHaveAttribute('data-spread', '')
  // The cover is alone, then pages pair up as 2-3, 4-5.
  await expect(stage.getByText('1 / 5')).toBeVisible()
  await page.locator('[tabindex="0"]').first().focus()
  await page.keyboard.press('ArrowRight')
  await expect(stage.getByText('2–3 / 5')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(stage.getByText('4–5 / 5')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(stage.getByText('2–3 / 5')).toBeVisible()

  // Single-page toggle lives in the overflow menu and is remembered.
  await page.getByRole('button', { name: 'Diğer seçenekler' }).first().click()
  await page.getByRole('button', { name: /Çift sayfa/ }).click()
  await expect(stage).not.toHaveAttribute('data-spread', '')
  expect(await page.evaluate(() => localStorage.getItem('akademik-not:pdf-spread'))).toBe('0')
})
