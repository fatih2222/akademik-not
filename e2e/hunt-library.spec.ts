import { expect, test, type Page } from '@playwright/test'

function watch(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  return errors
}

async function seedBooks(page: Page, n = 3) {
  await page.goto('./')
  await page.evaluate(async (count) => {
    const d = await import('/src/data/index.ts')
    for (let i = 0; i < count; i++) {
      const s = await d.createSource({ title: `Kitap ${i + 1}`, authors: [`Yazar ${i + 1}`], totalPages: 100, year: 2000 + i })
      if (i === 0) await d.setReadingStatus(s.id, 'reading')
      if (i === 1) await d.updateSource(s.id, { favorite: true })
    }
  }, n)
}

test('add book manually: validation, cancel, save', async ({ page }) => {
  const errors = watch(page)
  await page.goto('./sources')
  await page.getByRole('button', { name: 'Kitap ekle' }).first().click()
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('button', { name: 'Kaynağı ekle' }).click()
  await expect(dlg.getByText('Başlık gereklidir.')).toBeVisible()
  await dlg.getByRole('textbox', { name: /^Başlık/ }).fill('Test Kitabı')
  await expect(dlg.getByRole('textbox', { name: /^Başlık/ })).toHaveValue('Test Kitabı')
  await dlg.getByLabel('Toplam sayfa').fill('0')
  await expect(dlg.getByLabel('Toplam sayfa')).toHaveValue('0')
  // CI is slower: retry the submit until the validation message shows (a click can land mid-layout).
  await expect(async () => {
    await dlg.getByRole('button', { name: 'Kaynağı ekle' }).click()
    await expect(dlg.getByText(/pozitif/)).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 10_000 })
  await dlg.getByLabel('Toplam sayfa').fill('200')
  await dlg.getByRole('button', { name: 'Daha fazla bilgi' }).click()
  await dlg.getByLabel('Şu anki sayfa').fill('300')
  await dlg.getByRole('button', { name: 'Kaynağı ekle' }).click()
  await expect(dlg.getByText(/toplam sayfadan büyük/)).toBeVisible()
  await dlg.getByLabel('Şu anki sayfa').fill('50')
  await dlg.getByLabel('Durum').selectOption('reading')
  await dlg.getByRole('button', { name: 'Kaynağı ekle' }).click()
  await expect(page).toHaveURL(/\/sources\/.+/)
  await expect(page.getByRole('heading', { level: 1, name: 'Test Kitabı' })).toBeVisible()
  expect(errors).toEqual([])
})

test('cancel add discards and reopen is empty', async ({ page }) => {
  await page.goto('./sources')
  await page.getByRole('button', { name: 'Kitap ekle' }).first().click()
  await page.getByRole('dialog').getByRole('textbox', { name: /^Başlık/ }).fill('Silinecek')
  await page.getByRole('dialog').getByRole('button', { name: 'Vazgeç' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Kitap ekle' }).first().click()
  await expect(page.getByRole('dialog').getByRole('textbox', { name: /^Başlık/ })).toHaveValue('')
})

test('library filters, view, sort, search', async ({ page }) => {
  const errors = watch(page)
  await seedBooks(page)
  await page.goto('./sources')
  await expect(page.getByText('Kitap 1').first()).toBeVisible()
  await page.getByRole('button', { name: /Süz/ }).click()
  await page.getByRole('tab', { name: /Okunuyor/ }).click()
  await expect(page.getByText('1 kaynak gösteriliyor')).toBeVisible()
  await page.getByRole('tab', { name: /Tümü/ }).click()
  await page.getByRole('radio', { name: 'Liste' }).click()
  await page.getByLabel('Sıralama').selectOption('title')
  await page.getByLabel('Kitaplıkta ara').fill('kitap 2')
  await expect(page.getByText('1 kaynak gösteriliyor')).toBeVisible()
  await page.getByLabel('Kitaplıkta ara').fill('zzz')
  await expect(page.getByText('Eşleşen kaynak bulunamadı')).toBeVisible()
  expect(errors).toEqual([])
})

test('book detail: edit, rating, favorite, status, trash and undo', async ({ page }) => {
  const errors = watch(page)
  await seedBooks(page, 1)
  await page.goto('./sources')
  await page.getByText('Kitap 1').first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Kitap 1' })).toBeVisible()
  // status dialog
  await page.getByRole('button', { name: 'Okuma durumunu değiştir' }).click()
  await page.getByLabel('Şu anki sayfa').fill('40')
  await page.getByRole('button', { name: 'Kaydet' }).click()
  await expect(page.getByRole('button', { name: 'Okuma durumunu değiştir' })).toContainText('s. 40 / 100')
  // too large
  await page.getByRole('button', { name: 'Okuma durumunu değiştir' }).click()
  await page.getByLabel('Şu anki sayfa').fill('400')
  await page.getByRole('button', { name: 'Kaydet' }).click()
  await expect(page.getByText('toplam sayfası 100')).toBeVisible()
  await page.getByRole('button', { name: 'Vazgeç' }).click()
  // edit
  await page.getByRole('button', { name: 'Diğer işlemler' }).click()
  await page.getByRole('menuitem', { name: 'Düzenle' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByRole('textbox', { name: /^Başlık/ })).toHaveValue('Kitap 1')
  await dlg.getByRole('textbox', { name: /^Başlık/ }).fill('Yeni Ad')
  await dlg.getByRole('button', { name: 'Değişiklikleri kaydet' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Yeni Ad' })).toBeVisible()
  // trash
  await page.getByRole('button', { name: 'Diğer işlemler' }).click()
  await page.getByRole('menuitem', { name: 'Çöp kutusuna taşı' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Çöp kutusuna taşı' }).click()
  await expect(page).toHaveURL(/\/sources$/)
  await page.getByRole('button', { name: 'Geri al' }).click()
  await expect(page.getByText('Kaynak geri yüklendi.')).toBeVisible()
  await page.goto('./sources')
  await expect(page.getByText('Yeni Ad').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('collections: create, add book through edit, rename, delete', async ({ page }) => {
  const errors = watch(page)
  await seedBooks(page, 2)
  await page.goto('./collections')
  await page.getByRole('button', { name: /Yeni raf|İlk rafı oluştur/ }).first().click()
  await page.getByRole('dialog').getByLabel('Raf adı').fill('Felsefe')
  await page.getByRole('dialog').getByRole('button', { name: /Oluştur|Kaydet/ }).click()
  await expect(page.getByText('Felsefe').first()).toBeVisible()
  await page.getByRole('link', { name: /Felsefe/ }).click()
  await expect(page.getByRole('heading', { name: 'Kitaplar ve kaynaklar' })).toHaveCount(0)
  await page.goto('./sources')
  await page.getByText('Kitap 2').first().click()
  await page.getByRole('button', { name: 'Diğer işlemler' }).click()
  await page.getByRole('menuitem', { name: 'Düzenle' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Felsefe' }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Değişiklikleri kaydet' }).click()
  await expect(page.getByText('Kaynak güncellendi.')).toBeVisible()
  await page.goto('./collections')
  await page.getByRole('link', { name: /Felsefe/ }).click()
  await expect(page.getByRole('link', { name: /Kitap 2/ })).toBeVisible()
  await page.getByRole('button', { name: 'Rafı sil' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Rafı sil' }).click()
  await expect(page).toHaveURL(/\/collections$/)
  expect(errors).toEqual([])
})

test('trash page: restore, purge, empty', async ({ page }) => {
  const errors = watch(page)
  await seedBooks(page, 2)
  await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    const list = await d.listSources()
    const n = await d.createNote({ title: 'bir not', kind: 'quote', sourceId: list[0].id, plainText: 'x' } as never)
    await d.trashSource(list[0].id, { withNotes: true })
    await d.trashSource(list[1].id, { withNotes: false })
    void n
  })
  await page.goto('./trash')
  await expect(page.getByText('Kaynaklar (2)')).toBeVisible()
  await page.getByRole('button', { name: 'Geri yükle' }).first().click()
  await expect(page.getByText('Kaynaklar (1)')).toBeVisible()
  await page.getByRole('button', { name: 'Kalıcı olarak sil' }).first().click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Kalıcı olarak sil' }).click()
  await expect(page.getByText('Çöp kutusu boş')).toBeVisible()
  expect(errors).toEqual([])
})

test('home page with data', async ({ page }) => {
  const errors = watch(page)
  await seedBooks(page, 3)
  await page.goto('./')
  await expect(page.getByText('Okumaya devam et')).toBeVisible()
  await expect(page.getByRole('link', { name: /Devam et|devam et/ }).first()).toBeVisible()
  expect(errors).toEqual([])
})

async function seedNotes(page: Page) {
  await page.goto('./')
  await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    const s = await d.createSource({ title: 'Saf Aklın Eleştirisi', authors: ['Kant'] })
    for (const t of ['elma armut', 'elma kiraz', 'muz portakal']) {
      await d.createNote({ title: t, kind: 'free', sourceId: s.id, plainText: `${t} metni` } as never)
    }
  })
}

test('search: typing, tabs, keyboard, enter opens hit', async ({ page }) => {
  const errors = watch(page)
  await seedNotes(page)
  await page.goto('./search')
  const box = page.getByRole('combobox', { name: 'Ara' })
  await box.fill('elma')
  await expect(page.getByText('2 sonuç')).toBeVisible()
  await page.getByRole('radio', { name: /Kaynaklar/ }).click()
  await expect(page).toHaveURL(/t=source/)
  await page.getByRole('radio', { name: /Notlar/ }).click()
  await expect(page.locator('#res-0')).toBeVisible()
  await box.press('ArrowDown')
  await expect(page.locator('#res-1')).toHaveAttribute('aria-current', 'true')
  await box.press('Enter')
  await expect(page).toHaveURL(/\/notes\//)
  await page.goBack()
  await expect(box).toHaveValue('elma')
  await box.fill('zzzz')
  await expect(page.getByText('Sonuç bulunamadı')).toBeVisible()
  expect(errors).toEqual([])
})

test('search: query from URL change while on the page is applied (palette "all results")', async ({ page }) => {
  await seedNotes(page)
  await page.goto('./search?q=elma')
  const box = page.getByRole('combobox', { name: 'Ara' })
  await expect(page.getByText('2 sonuç')).toBeVisible()
  await page.evaluate(() => {
    history.pushState({}, '', '/search?q=muz')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(box).toHaveValue('muz')
  await expect(page.getByText('1 sonuç')).toBeVisible()
})

test('search: saved search and recent search', async ({ page }) => {
  const errors = watch(page)
  await seedNotes(page)
  await page.goto('./search')
  const box = page.getByRole('combobox', { name: 'Ara' })
  await box.fill('kiraz')
  await expect(page.getByText('1 sonuç')).toBeVisible()
  await page.getByRole('button', { name: 'Aramayı kaydet' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kaydet' }).click()
  await box.fill('')
  await expect(page.getByRole('region', { name: 'Kayıtlı aramalar' })).toBeVisible()
  await page.getByRole('region', { name: 'Kayıtlı aramalar' }).getByRole('button', { name: 'kiraz', exact: true }).tap()
  await expect(box).toHaveValue('kiraz')
  await expect(page.getByText('1 sonuç')).toBeVisible()
  expect(errors).toEqual([])
})

test('no horizontal overflow on library pages', async ({ page }) => {
  await seedBooks(page, 4)
  await seedNotes(page)
  const ids = await page.evaluate(async () => {
    const d = await import('/src/data/index.ts')
    const c = await d.createCollection({ name: 'Çok uzun bir raf adı ' + 'x'.repeat(60) })
    return { s: (await d.listSources())[0].id, c: c.id }
  })
  for (const path of ['./', './sources', `./sources/${ids.s}`, './search?q=elma', './collections', `./collections/${ids.c}`, './trash']) {
    await page.goto(path)
    await page.waitForTimeout(400)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(over, path).toBeLessThanOrEqual(0)
  }
})

test('library filters keep their place while the books load', async ({ page }) => {
  await seedBooks(page)
  await page.addInitScript(() => {
    const seen: number[] = []
    Object.assign(window, { __tops: seen })
    const look = () => {
      const box = document.querySelector('input[aria-label="Kitaplıkta ara"]')
      if (box) seen.push(Math.round(box.getBoundingClientRect().top))
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await page.goto('./sources')
  await expect(page.getByRole('tab', { name: /Okunuyor/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: /Yarım/ })).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  const tops = await page.evaluate(() => (window as unknown as { __tops: number[] }).__tops)
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1)
})
