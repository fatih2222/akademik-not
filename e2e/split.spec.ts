import { expect, test, type Page } from '@playwright/test'

function tinyPdf(): Buffer {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  const stream = 'BT /F1 18 Tf 40 150 Td (Deneme sayfasi) Tj ET'
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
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
  await (await chooser).setFiles({ name: 'deneme.pdf', mimeType: 'application/pdf', buffer: tinyPdf() })
  await page.waitForTimeout(1500)
  if (!/\/pdf\//.test(page.url())) {
    await page.getByText(/deneme/i).first().click()
    const open = page.getByRole('link', { name: /PDF'i aç|Oku|PDF/ }).first()
    if (await open.count()) await open.click()
  }
  await expect(page).toHaveURL(/\/pdf\//, { timeout: 10_000 })
}

test('PDF split view: note panel opens and accepts text', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 1280, height: 800 })
  await openPdf(page)
  await page.getByRole('button', { name: /Not paneli/ }).click()
  await page.getByRole('button', { name: /Yeni not/ }).last().click()
  const ed = page.locator('.ProseMirror').last()
  await expect(ed).toBeVisible({ timeout: 10_000 })
  await ed.click()
  await page.keyboard.type('Yan panel notu')
  await page.waitForTimeout(1000)
  await page.goto('./notes')
  await expect(page.getByText('Yan panel notu').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('PDF reader: selecting text and tapping Alıntı quotes into the side note; panel is remembered', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 1280, height: 800 })
  await openPdf(page)
  const span = page.locator('[data-text-layer] span').first()
  await expect(span).toBeVisible({ timeout: 15_000 })
  await page.evaluate(() => {
    const el = document.querySelector('[data-text-layer] span')!
    const r = document.createRange()
    r.selectNodeContents(el)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(r)
  })
  await page.getByRole('button', { name: 'Alıntı', exact: true }).click({ timeout: 10_000 })
  const quote = page.locator('.ProseMirror blockquote[data-page="1"]')
  await expect(quote).toContainText('Deneme', { timeout: 10_000 })
  await page.waitForTimeout(1200)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Not paneli', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.ProseMirror blockquote[data-page="1"]')).toContainText('Deneme', { timeout: 10_000 })
  expect(errors).toEqual([])
})
