import { expect, test, type Page } from '@playwright/test'

const MD_A = ['# Egemenlik kuramları', '', 'Üç **temel** yaklaşım:', '', '- [x] Hobbes', '- [ ] Locke', '', '| Yazar | Eser |', '| --- | --- |', '| Kant | Kritik |'].join('\n')
const MD_B = ['## Alt başlık', '', '1. bir', '2. iki', '', '> alıntı'].join('\n')
const file = (name: string, text: string) => ({ name, mimeType: 'text/markdown', buffer: Buffer.from(text, 'utf8') })

function watch(page: Page) {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
  return errs
}

test('Ayarlar: several Markdown files become notes with tables and task lists', async ({ page }) => {
  const errs = watch(page)
  await page.goto('./settings')
  await page.getByLabel('İçe aktarılacak Markdown dosyaları').setInputFiles([file('a.md', MD_A), file('Ders 3.MD', MD_B)])
  await expect(page.getByText('2 not içe aktarıldı.')).toBeVisible()
  await page.goto('./notes')
  await expect(page.locator('main').getByText('Egemenlik kuramları').first()).toBeVisible()
  await expect(page.locator('main').getByText('Ders 3').first()).toBeVisible()
  await page.locator('main').getByText('Egemenlik kuramları').first().click()
  await expect(page).toHaveURL(/\/notes\/./)
  const pm = page.locator('.ProseMirror')
  await expect(pm.locator('table')).toBeVisible()
  await expect(pm.locator('strong', { hasText: 'temel' })).toBeVisible()
  await expect(pm.locator('ul[data-type="taskList"] li')).toHaveCount(2)
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toHaveValue('Egemenlik kuramları')
  expect(errs).toEqual([])
})

test('Notlar: one Markdown file opens as a new note', async ({ page }) => {
  await page.goto('./notes')
  await page.getByLabel('İçe aktarılacak Markdown dosyaları').setInputFiles([file('Ders 3.md', MD_B)])
  await expect(page).toHaveURL(/\/notes\/./)
  await expect(page.getByRole('textbox', { name: 'Başlık' })).toHaveValue('Ders 3')
  const pm = page.locator('.ProseMirror')
  await expect(pm.locator('h2', { hasText: 'Alt başlık' })).toBeVisible()
  await expect(pm.locator('ol li')).toHaveCount(2)
  await expect(pm.locator('blockquote')).toContainText('alıntı')
})

test('pasted Markdown stays plain until Biçimlendir is tapped', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  await expect(page).toHaveURL(/\/notes\/./)
  const pm = page.locator('.ProseMirror')
  await pm.click()
  await pm.evaluate((el, text) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', text)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }, '## Başlık\n\n- bir\n- iki')
  await expect(pm).toContainText('## Başlık')
  await page.getByRole('button', { name: 'Biçimlendir' }).click()
  await expect(pm.locator('h2', { hasText: 'Başlık' })).toBeVisible()
  await expect(pm.locator('ul li')).toHaveCount(2)
  await expect(pm).not.toContainText('## Başlık')
})

test('plain prose paste shows no Markdown offer', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: /^Not( ekle)?$/ }).first().click()
  const pm = page.locator('.ProseMirror')
  await pm.click()
  await pm.evaluate((el) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', 'Hobbes egemenliği 2 * 3 kez anlatır.')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await expect(pm).toContainText('Hobbes egemenliği')
  await page.waitForTimeout(500)
  await expect(page.getByRole('button', { name: 'Biçimlendir' })).toHaveCount(0)
})
