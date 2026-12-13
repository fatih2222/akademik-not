import { expect, test, type Page } from '@playwright/test'
import { openPdf, trackErrors } from './helpers/pdf'

/** A one-page PDF that holds only a picture of text (what a scanned book is). */
async function scannedPdf(page: Page): Promise<Buffer> {
  await page.goto('./')
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 900
    c.height = 600
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = '#000'
    ctx.font = 'bold 64px Arial, sans-serif'
    ctx.fillText('Kitap okuma', 60, 150)
    ctx.fillText('felsefe tarihi', 60, 300)
    ctx.fillText('akademik not', 60, 450)
    return c.toDataURL('image/jpeg', 0.92).split(',')[1]
  })
  const data = Buffer.from(jpeg, 'base64')
  const head = (n: number, body: string) => `${n} 0 obj\n${body}\nendobj\n`
  const content = 'q 450 0 0 300 0 0 cm /Im0 Do Q'
  const parts: (string | Buffer)[] = []
  const offs: number[] = []
  let len = 0
  const push = (x: string | Buffer) => {
    parts.push(x)
    len += Buffer.byteLength(x as string)
  }
  push('%PDF-1.4\n')
  const objs: (string | Buffer)[][] = [
    [head(1, '<< /Type /Catalog /Pages 2 0 R >>')],
    [head(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')],
    [head(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 450 300] /Contents 5 0 R /Resources << /XObject << /Im0 4 0 R >> >> >>')],
    [`4 0 obj\n<< /Type /XObject /Subtype /Image /Width 900 /Height 600 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>\nstream\n`, data, '\nendstream\nendobj\n'],
    [head(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`)],
  ]
  for (const o of objs) {
    offs.push(len)
    for (const x of o) push(x)
  }
  const xref = len
  push(`xref\n0 6\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)
  return Buffer.concat(parts.map((x) => (typeof x === 'string' ? Buffer.from(x, 'latin1') : x)))
}

test('a scanned page is recognised, searchable and selectable', async ({ page }) => {
  test.setTimeout(180_000)
  const errors = trackErrors(page)
  const pdf = await scannedPdf(page)
  await openPdf(page, pdf, 'tarama.pdf')
  await expect(page.locator('[data-page-number="1"] canvas').first()).toBeVisible({ timeout: 15_000 })

  await page.getByRole('button', { name: 'Ara', exact: true }).click()
  await expect(page.getByText('Bu PDF taranmış görünüyor')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Tüm kitabı tanı' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Metni tanı', exact: true }).click()

  // Recognised: the notice goes away and the selectable text layer appears.
  await expect(page.getByText('Bu PDF taranmış görünüyor')).toHaveCount(0, { timeout: 150_000 })
  const layer = page.locator('[data-page-number="1"] [data-text-layer] [data-ocr]')
  await expect(layer).toHaveCount(1, { timeout: 15_000 })
  await expect(layer.locator('span').first()).toBeVisible()
  expect((await layer.textContent())?.toLowerCase()).toContain('felsefe')

  // In-reader search finds the recognised text.
  await page.getByLabel('PDF içinde ara').fill('felsefe')
  await expect(page.getByText('1 / 1')).toBeVisible({ timeout: 10_000 })

  // The text can be selected like a text PDF.
  await page.evaluate(() => {
    const s = document.querySelector('[data-page-number="1"] [data-ocr] span')!
    const r = document.createRange()
    r.selectNodeContents(s)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(r)
  })
  await expect(page.getByRole('toolbar', { name: 'Seçim' })).toBeVisible({ timeout: 5000 })

  // Survives a reload (stored, not re-recognised).
  await page.reload()
  await expect(page.locator('[data-page-number="1"] [data-ocr]')).toHaveCount(1, { timeout: 20_000 })
  expect(errors.filter((e) => !/Failed to load resource|favicon/.test(e))).toEqual([])
})
