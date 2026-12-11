import { expect, test, type Page } from '@playwright/test'

async function newPage(page: Page, title: string) {
  const before = page.url()
  await page.getByRole('button', { name: /İlk sayfanı oluştur|Yeni sayfa/ }).first().click()
  await expect(page).not.toHaveURL(before)
  await expect(page).toHaveURL(/notes\/./)
  const titleBox = page.getByRole('textbox', { name: 'Başlık' })
  await expect(titleBox).toHaveValue('')
  await titleBox.fill(title)
  await page.locator('.ProseMirror').click()
  await page.keyboard.type(`${title} metni`)
  await page.waitForTimeout(800)
}

test('page tree: drag a page into another, reorder, and back to the top level', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('./')
  const tree = page.getByRole('tree', { name: 'Sayfalar' })
  await newPage(page, 'Alfa')
  await newPage(page, 'Beta')
  await newPage(page, 'Gama')
  await expect(tree.getByRole('link', { name: 'Gama', exact: true })).toBeVisible({ timeout: 10_000 })

  const box = async (name: string) => {
    const b = await tree.getByRole('link', { name, exact: true }).boundingBox()
    if (!b) throw new Error(`no box for ${name}`)
    return b
  }
  const drag = async (from: string, to: string, where: 'top' | 'middle' | 'bottom') => {
    const a = await box(from)
    const b = await box(to)
    const y = where === 'top' ? b.y + 3 : where === 'bottom' ? b.y + b.height - 3 : b.y + b.height / 2
    await page.mouse.move(a.x + 30, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(a.x + 40, a.y + a.height / 2 + 12, { steps: 4 })
    await page.mouse.move(b.x + 40, y, { steps: 8 })
    await page.mouse.up()
  }

  // Drop Gama on the middle of Alfa: it becomes a sub-page (and the row expands).
  await drag('Gama', 'Alfa', 'middle')
  await expect(page.getByText('Taşındı')).toBeVisible()
  const alfa = tree.getByRole('treeitem').filter({ has: page.getByRole('link', { name: 'Alfa', exact: true }) }).first()
  await expect(alfa.getByRole('group').getByRole('link', { name: 'Gama', exact: true })).toBeVisible()

  // Drop Gama above Alfa (top quarter): top-level sibling again, listed first.
  await drag('Gama', 'Alfa', 'top')
  await expect.poll(async () => (await tree.locator(':scope > li > div a').allInnerTexts()).map((t) => t.trim())).toEqual(['Gama', 'Alfa', 'Beta'])

  // Clicking still navigates.
  await tree.getByRole('link', { name: 'Beta', exact: true }).click()
  await expect(page).toHaveURL(/notes\/./)
})
