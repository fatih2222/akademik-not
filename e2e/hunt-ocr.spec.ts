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
  await expect(page.getByText('1 / 1', { exact: true })).toBeVisible({ timeout: 10_000 })

  // The text can be selected like a text PDF.
  await page.evaluate(() => {
    const s = document.querySelector('[data-page-number="1"] [data-ocr] span')!
    const r = document.createRange()
    r.selectNodeContents(s)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(r)
  })
  await expect(page.getByRole('toolbar', { name: 'Seçim' })).toBeVisible({ timeout: 15_000 }) // slow CI runners need longer after OCR

  // Survives a reload (stored, not re-recognised).
  await page.reload()
  await expect(page.locator('[data-page-number="1"] [data-ocr]')).toHaveCount(1, { timeout: 20_000 })
  expect(errors.filter((e) => !/Failed to load resource|favicon/.test(e))).toEqual([])
})

async function scannedBook(page: Page, n: number): Promise<Buffer> {
  await page.goto('./')
  const jpegs: string[] = await page.evaluate((count) => {
    const words = ['felsefe', 'tarihi', 'akademik', 'okuma', 'kitap', 'bilgi', 'toplum', 'yontem']
    return Array.from({ length: count }, (_, i) => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 1200
      const ctx = c.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 900, 1200); ctx.fillStyle = '#000'
      ctx.font = 'bold 64px Arial, sans-serif'
      ctx.fillText('Sayfa ' + (i + 1), 60, 150); ctx.fillText(words[i % 8] + ' ' + words[(i + 3) % 8], 60, 300); ctx.fillText('akademik not ' + i, 60, 450)
      return c.toDataURL('image/jpeg', 0.85).split(',')[1]
    })
  }, n)
  const parts: Buffer[] = []; let len = 0; const offs: number[] = []
  const push = (x: string | Buffer) => { const b = typeof x === 'string' ? Buffer.from(x, 'latin1') : x; parts.push(b); len += b.length }
  push('%PDF-1.4\n')
  const objs: (string | Buffer)[][] = [['1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'], [`2 0 obj\n<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${n} >>\nendobj\n`]]
  for (let i = 0; i < n; i++) {
    const d = Buffer.from(jpegs[i], 'base64'); const id = 3 + i * 3; const content = 'q 450 0 0 600 0 0 cm /Im0 Do Q'
    objs.push([`${id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 450 600] /Contents ${id + 2} 0 R /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> >>\nendobj\n`])
    objs.push([`${id + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width 900 /Height 1200 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${d.length} >>\nstream\n`, d, '\nendstream\nendobj\n'])
    objs.push([`${id + 2} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`])
  }
  for (const o of objs) { offs.push(len); for (const x of o) push(x) }
  const xref = len
  push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)
  return Buffer.concat(parts)
}

test('a stopped book recognition can be resumed after a reload', async ({ page }) => {
  test.setTimeout(180_000)
  const errors = trackErrors(page)
  await openPdf(page, await scannedBook(page, 40), 'tarama-kitap-deneme.pdf')
  await page.getByRole('button', { name: 'Ara', exact: true }).click()
  await expect(page.getByText('Bu PDF taranmış görünüyor')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Tüm kitabı tanı' }).first().click()
  await expect(page.getByText(/Metin tanınıyor: [2-9] \//)).toBeVisible({ timeout: 40_000 })
  await page.getByRole('button', { name: 'Durdur' }).click()
  // Half recognised: the reader keeps offering the rest instead of going silent.
  await expect(page.getByText(/henüz tanınmadı|Bu PDF taranmış görünüyor/)).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('button', { name: 'Tüm kitabı tanı' }).first()).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Ara', exact: true }).click()
  await expect(page.getByText(/henüz tanınmadı|Bu PDF taranmış görünüyor/)).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Tüm kitabı tanı' }).first().click()
  await expect(page.getByText(/henüz tanınmadı|Bu PDF taranmış görünüyor|Metin tanınıyor/)).toHaveCount(0, { timeout: 120_000 })
  expect(errors.filter((e) => !/Failed to load resource|favicon/.test(e))).toEqual([])
})
