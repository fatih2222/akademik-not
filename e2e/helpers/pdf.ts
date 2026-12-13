import { expect, type Page } from '@playwright/test'

const LOREM =
  'Bilgi toplumunda okuma bir aliskanlik degil bir yontemdir. Metni anlamak icin once soru sormak gerekir ve her bolum yeni bir soru dogurur.'

/**
 * A PDF with `n` pages. Each page shows "Sayfa N"; `a4` pages are A4 sized and full of text
 * (realistic for layout checks), otherwise small square pages (fast).
 */
/** `cover`: a different size for page 1 (a small cover). `rotated`: 1-based pages that carry /Rotate 90 (a sideways table page, as in printed books). */
export function makePdf(n: number, a4 = false, rotated: number[] = [], cover?: [number, number]): Buffer {
  const objs: string[] = []
  const pageIds = Array.from({ length: n }, (_, i) => 4 + i * 2)
  const [w, h] = a4 ? [595, 842] : [300, 300]
  objs.push('<< /Type /Catalog /Pages 2 0 R >>')
  objs.push(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${n} >>`)
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  for (let i = 0; i < n; i++) {
    let stream = a4 ? `BT /F1 20 Tf 60 770 Td (Sayfa ${i + 1}) Tj ET` : `BT /F1 24 Tf 40 150 Td (Sayfa ${i + 1}) Tj ET`
    if (a4) {
      stream += ' BT /F1 10.5 Tf 15 TL 60 735 Td'
      for (let l = 0; l < 44; l++) stream += ` (${LOREM.slice((l * 7) % 40, ((l * 7) % 40) + 88)}) Tj T*`
      stream += ' ET'
    }
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${i === 0 && cover ? cover[0] : w} ${i === 0 && cover ? cover[1] : h}]${rotated.includes(i + 1) ? ' /Rotate 90' : ''} /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`)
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

/** Uploads a PDF from the library and lands in the reader. */
export async function openPdf(page: Page, buffer: Buffer, name = 'sayfali.pdf') {
  await page.goto('./sources')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'PDF yükle' }).first().click()
  await (await chooser).setFiles({ name, mimeType: 'application/pdf', buffer })
  await page.waitForURL(/\/pdf\//, { timeout: 8000 }).catch(() => undefined)
  if (!/\/pdf\//.test(page.url())) {
    await page.locator('main').getByText(new RegExp(name.replace(/\.pdf$/, '').replace(/[-_ ]/g, '[-_ ]'), 'i')).first().click()
    const open = page.locator('main').getByRole('link', { name: /PDF['’]i aç|Oku|PDF/ }).first()
    if (await open.count()) await open.click()
  }
  await expect(page).toHaveURL(/\/pdf\//, { timeout: 10_000 })
}

/** The bottom bar's page label ("3 / 5", "2–3 / 5"). */
export const pageLabel = (page: Page) => page.getByRole('button', { name: /^Sayfaya git/ })

export async function goToPage(page: Page, n: number) {
  await pageLabel(page).click()
  await page.getByLabel('Sayfa numarası').fill(String(n))
  await page.getByLabel('Sayfa numarası').press('Enter')
}

export async function setMode(page: Page, mode: 'Sayfa' | 'Kaydırma') {
  await page.getByRole('button', { name: 'Görünüm' }).click()
  await page.getByRole('radio', { name: mode }).click()
  await page.keyboard.press('Escape')
}

/** Touch-like pointer drag across the reading area. */
export async function swipe(page: Page, dx: number, dy = 0) {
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

/** Selects the first text span of page `n` programmatically. */
export async function selectText(page: Page, n = 1) {
  await expect(page.locator(`[data-page-number="${n}"] [data-text-layer] span`).first()).toBeVisible({ timeout: 15_000 })
  await page.evaluate((p) => {
    const s = document.querySelector(`[data-page-number="${p}"] [data-text-layer] span`)!
    const r = document.createRange()
    r.selectNodeContents(s)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(r)
  }, n)
}

export function trackErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  return errors
}
