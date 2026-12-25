import { describe, expect, it } from 'vitest'
import { CITATION_STYLES, type CitableSource, bibtexKey, formatCitation, formatInText, toBibTeX, toRIS } from './index'
import { foldAscii, initials, parseName } from './names'

const MAR_5_2024 = new Date(2024, 2, 5).getTime()

const KANT: CitableSource = {
  type: 'book',
  title: 'Saf Akıl Eleştirisi',
  authors: ['Immanuel Kant'],
  year: 1998,
  originalYear: 1781,
  publisher: 'Say Yayınları',
  city: 'İstanbul',
  translators: ['Hasan Ali Yücel'],
}

const TURKISH_ARTICLE: CitableSource = {
  type: 'article',
  title: 'Bilimsel düşünme',
  authors: ['Ayşe Demir'],
  year: 2018,
  journal: 'Eğitim Dergisi',
  volume: '12',
  issue: '3',
  pages: '45-67',
  doi: 'https://doi.org/10.1234/abc.5',
}

describe('name parsing', () => {
  it('parses given-family, family-given, particles, corporate and mononym', () => {
    expect(parseName('Immanuel Kant')).toEqual({ given: 'Immanuel', family: 'Kant', corporate: false })
    expect(parseName('Kant, Immanuel')).toEqual({ given: 'Immanuel', family: 'Kant', corporate: false })
    expect(parseName('Ahmet Hamdi Tanpınar')).toEqual({ given: 'Ahmet Hamdi', family: 'Tanpınar', corporate: false })
    expect(parseName('Ludwig van Beethoven')).toEqual({ given: 'Ludwig', family: 'van Beethoven', corporate: false })
    expect(parseName('van Gogh')).toEqual({ given: '', family: 'van Gogh', corporate: true })
    expect(parseName('Aristoteles')).toEqual({ given: '', family: 'Aristoteles', corporate: true })
    expect(parseName('{Türk Dil Kurumu}')).toEqual({ given: '', family: 'Türk Dil Kurumu', corporate: true })
    expect(parseName('   ')).toBeNull()
  })

  it('makes initials, including hyphenated, compact dotted and Turkish letters', () => {
    expect(initials('Ahmet Hamdi')).toBe('A. H.')
    expect(initials('Jean-Paul')).toBe('J.-P.')
    expect(initials('J.-P.')).toBe('J.-P.')
    expect(initials('J.R.R.')).toBe('J. R. R.')
    expect(initials('İsmail')).toBe('İ.')
    expect(initials('Çağla Şükrü')).toBe('Ç. Ş.')
  })

  it('folds Turkish diacritics to ASCII', () => {
    expect(foldAscii('Tanpınar Çiçek Gölge Şehir Ödev Üç İstanbul')).toBe('Tanpinar Cicek Golge Sehir Odev Uc Istanbul')
  })
})

describe('APA 7', () => {
  it('formats a translated book in Turkish with original-year note', () => {
    const c = formatCitation(KANT, 'apa')
    expect(c.text).toBe(
      "Kant, I. (1998). Saf Akıl Eleştirisi (H. A. Yücel, Çev.). Say Yayınları. (Orijinal eser 1781'de yayımlandı).",
    )
    expect(c.html).toContain('<i>Saf Akıl Eleştirisi</i>')
  })

  it('formats a translated book in English', () => {
    const c = formatCitation(KANT, 'apa', { lang: 'en' })
    expect(c.text).toBe('Kant, I. (1998). Saf Akıl Eleştirisi (H. A. Yücel, Trans.). Say Yayınları. (Original work published 1781).')
  })

  it('adds the edition in parentheses (tr and en)', () => {
    const book: CitableSource = { type: 'book', title: 'Psikoloji', authors: ['Ahmet Yılmaz'], year: 2020, edition: '2', publisher: 'Nobel' }
    expect(formatCitation(book, 'apa').text).toBe('Yılmaz, A. (2020). Psikoloji (2. baskı). Nobel.')
    expect(formatCitation(book, 'apa', { lang: 'en' }).text).toBe('Yılmaz, A. (2020). Psikoloji (2nd ed.). Nobel.')
  })

  it('uses the 2-author rule with ampersand', () => {
    const c = formatCitation(
      { type: 'book', title: 'X', authors: ['Immanuel Kant', 'Georg Wilhelm Friedrich Hegel'], year: 2001, publisher: 'P' },
      'apa',
    )
    expect(c.text).toBe('Kant, I., & Hegel, G. W. F. (2001). X. P.')
  })

  it('lists 3 to 20 authors with a comma before the ampersand', () => {
    const c = formatCitation(
      { type: 'book', title: 'T', authors: ['Ahmet Yılmaz', 'Ayşe Demir', 'Mehmet Kaya'], year: 2019, publisher: 'P' },
      'apa',
    )
    expect(c.text).toBe('Yılmaz, A., Demir, A., & Kaya, M. (2019). T. P.')
  })

  it('abbreviates more than 20 authors with an ellipsis', () => {
    const authors = Array.from({ length: 21 }, (_, i) => `Name${i} Fam${i}`)
    const c = formatCitation({ type: 'book', title: 'T', authors, year: 2010, publisher: 'P' }, 'apa')
    expect(c.text).toContain('Fam18, N., … Fam20, N. (2010).')
    expect(c.text).not.toContain('Fam19')
  })

  it('uses t.y. (tr) or n.d. (en) when there is no year, without dangling punctuation', () => {
    const src: CitableSource = { type: 'book', title: 'Notlar', authors: ['Ali Veli'], publisher: 'X' }
    expect(formatCitation(src, 'apa').text).toBe('Veli, A. (t.y.). Notlar. X.')
    expect(formatCitation(src, 'apa', { lang: 'en' }).text).toBe('Veli, A. (n.d.). Notlar. X.')
  })

  it('omits a missing publisher cleanly', () => {
    const c = formatCitation({ type: 'book', title: 'Notlar', authors: ['Ali Veli'], year: 2020 }, 'apa')
    expect(c.text).toBe('Veli, A. (2020). Notlar.')
  })

  it('formats an article with volume, issue, pages and DOI', () => {
    expect(formatCitation(TURKISH_ARTICLE, 'apa').text).toBe(
      'Demir, A. (2018). Bilimsel düşünme. Eğitim Dergisi, 12(3), 45–67. https://doi.org/10.1234/abc.5',
    )
    expect(formatCitation(TURKISH_ARTICLE, 'apa').html).toContain('<i>12</i>(3)')
  })

  it('formats a corporate author and does not include an access date', () => {
    const c = formatCitation(
      { type: 'pdf', title: 'Rapor', authors: ['{Türk Dil Kurumu}'], year: 2020, url: 'https://example.org/rapor.pdf', accessedAt: MAR_5_2024 },
      'apa',
    )
    expect(c.text).toBe('Türk Dil Kurumu. (2020). Rapor. https://example.org/rapor.pdf')
  })

  it('handles Turkish names with ç ğ ı İ ö ş ü', () => {
    const c = formatCitation({ type: 'book', title: 'Başlık', authors: ['Çağla Şükrü Öztürk'], year: 2021, publisher: 'Yayın' }, 'apa')
    expect(c.text).toBe('Öztürk, Ç. Ş. (2021). Başlık. Yayın.')
    const ig = formatCitation({ type: 'book', title: 'Başlık', authors: ['İsmail Ğazi'], year: 2021 }, 'apa')
    expect(ig.text).toBe('Ğazi, İ. (2021). Başlık.')
  })

  it('escapes HTML in the html output but not in text', () => {
    const c = formatCitation({ type: 'book', title: 'Tom & <Jerry>', authors: ['Ali Veli'], year: 2000 }, 'apa')
    expect(c.text).toBe('Veli, A. (2000). Tom & <Jerry>.')
    expect(c.html).toBe('Veli, A. (2000). <i>Tom &amp; &lt;Jerry&gt;</i>.')
  })
})

describe('MLA 9', () => {
  it('formats a translated book with edition in Turkish', () => {
    const c = formatCitation({ ...KANT, edition: '2' }, 'mla')
    expect(c.text).toBe('Kant, Immanuel. Saf Akıl Eleştirisi. Çev. Hasan Ali Yücel, 2. baskı, Say Yayınları, 1998.')
  })

  it('formats two authors with "and" and uses et al. for 3+', () => {
    const two = formatCitation({ type: 'book', title: 'X', authors: ['Immanuel Kant', 'Georg Hegel'], year: 2001, publisher: 'P' }, 'mla', { lang: 'en' })
    expect(two.text).toBe('Kant, Immanuel, and Georg Hegel. X. P, 2001.')
    const three = formatCitation({ type: 'book', title: 'X', authors: ['Immanuel Kant', 'Georg Hegel', 'Friedrich Schiller'], year: 2001, publisher: 'P' }, 'mla', { lang: 'en' })
    expect(three.text).toBe('Kant, Immanuel, et al. X. P, 2001.')
  })

  it('formats an article with quoted title, journal, pages and DOI', () => {
    const c = formatCitation(
      { type: 'article', title: 'On Reason', authors: ['Immanuel Kant'], year: 2020, journal: 'Philosophy Review', volume: '5', issue: '2', pages: '10-20', doi: '10.1000/xyz' },
      'mla',
      { lang: 'en' },
    )
    expect(c.text).toBe('Kant, Immanuel. “On Reason.” Philosophy Review, vol. 5, no. 2, 2020, pp. 10–20. https://doi.org/10.1000/xyz')
    expect(c.html).toContain('<i>Philosophy Review</i>')
  })

  it('adds the access date for a URL source (en and tr)', () => {
    const src: CitableSource = { type: 'pdf', title: 'Report', authors: ['{Türk Dil Kurumu}'], year: 2020, publisher: 'TDK', url: 'https://example.org/r.pdf', accessedAt: MAR_5_2024 }
    expect(formatCitation(src, 'mla', { lang: 'en' }).text).toBe(
      'Türk Dil Kurumu. Report. TDK, 2020, https://example.org/r.pdf. Accessed 5 Mar. 2024.',
    )
    expect(formatCitation(src, 'mla').text).toContain('Erişim: 5 Mart 2024.')
  })

  it('names the editor for editor-only books (tr and en)', () => {
    const edited: CitableSource = { type: 'book', title: 'Derleme', authors: [], editors: ['Ayşe Demir'], year: 2020, publisher: 'Y' }
    expect(formatCitation(edited, 'mla').text).toBe('Demir, Ayşe, ed. Derleme. Y, 2020.')
    expect(formatCitation(edited, 'mla', { lang: 'en' }).text).toBe('Demir, Ayşe, editor. Derleme. Y, 2020.')
    expect(formatCitation({ ...edited, editors: ['Ayşe Demir', 'Ali Ak'] }, 'mla', { lang: 'en' }).text).toBe(
      'Demir, Ayşe, and Ali Ak, editors. Derleme. Y, 2020.',
    )
  })
})

describe('Chicago author-date', () => {
  it('shows the original year in parentheses before the copy year', () => {
    const c = formatCitation({ ...KANT, translators: ['Paul Guyer'], publisher: 'Cambridge University Press', city: 'Cambridge', title: 'Critique' }, 'chicago', { lang: 'en' })
    expect(c.text).toBe(
      'Kant, Immanuel. (1781) 1998. Critique. Translated by Paul Guyer. Cambridge: Cambridge University Press.',
    )
  })

  it('formats an article with volume and issue in parentheses', () => {
    const c = formatCitation(
      { type: 'article', title: 'On Reason', authors: ['Immanuel Kant', 'Georg Hegel'], year: 2020, journal: 'Philosophy Review', volume: '5', issue: '2', pages: '10-20' },
      'chicago',
      { lang: 'en' },
    )
    expect(c.text).toBe('Kant, Immanuel, and Georg Hegel. 2020. “On Reason.” Philosophy Review 5 (2): 10–20.')
  })

  it('adds "Accessed" date before the URL', () => {
    const c = formatCitation(
      { type: 'pdf', title: 'Report', authors: ['Ahmet Yılmaz'], year: 2020, url: 'https://example.org/r.pdf', accessedAt: MAR_5_2024 },
      'chicago',
      { lang: 'en' },
    )
    expect(c.text).toBe('Yılmaz, Ahmet. 2020. Report. Accessed March 5, 2024. https://example.org/r.pdf')
  })

  it('names the editor for editor-only books (tr and en)', () => {
    const edited: CitableSource = { type: 'book', title: 'Derleme', authors: [], editors: ['Ayşe Demir'], year: 2020, publisher: 'Y' }
    expect(formatCitation(edited, 'chicago').text).toBe('Demir, Ayşe, ed. 2020. Derleme. Y.')
    expect(formatCitation({ ...edited, editors: ['Ayşe Demir', 'Ali Ak'] }, 'chicago', { lang: 'en' }).text).toBe(
      'Demir, Ayşe, and Ali Ak, eds. 2020. Derleme. Y.',
    )
  })
})

describe('Harvard', () => {
  it('formats a book with edition and publisher', () => {
    const c = formatCitation({ ...KANT, translators: [], originalYear: 1781, edition: '2', publisher: 'Cambridge University Press', city: 'Cambridge' }, 'harvard', { lang: 'en' })
    expect(c.text).toBe('Kant, I. (1781/1998) Saf Akıl Eleştirisi. 2nd edn. Cambridge: Cambridge University Press.')
  })

  it('formats an article with three authors and DOI', () => {
    const c = formatCitation(
      { type: 'article', title: 'On Reason', authors: ['Immanuel Kant', 'Georg Hegel', 'Friedrich Schiller'], year: 2020, journal: 'Philosophy Review', volume: '5', issue: '2', pages: '10-20', doi: '10.1000/xyz' },
      'harvard',
      { lang: 'en' },
    )
    expect(c.text).toBe("Kant, I., Hegel, G. and Schiller, F. (2020) 'On Reason', Philosophy Review, 5(2), pp. 10–20. doi: 10.1000/xyz.")
  })

  it('shows the access date with Available at for web sources', () => {
    const c = formatCitation({ type: 'pdf', title: 'Report', authors: ['Ahmet Yılmaz'], year: 2020, url: 'https://example.org/r.pdf', accessedAt: MAR_5_2024 }, 'harvard', { lang: 'en' })
    expect(c.text).toBe('Yılmaz, A. (2020) Report. Available at: https://example.org/r.pdf (Accessed: 5 March 2024).')
  })

  it('names the editor for editor-only books and omits extra dot on authorless entries', () => {
    const edited: CitableSource = { type: 'book', title: 'Derleme', authors: [], editors: ['Ayşe Demir'], year: 2020, publisher: 'Y' }
    expect(formatCitation(edited, 'harvard').text).toBe('Demir, A. (ed.) (2020) Derleme. Y.')
    expect(formatCitation({ ...edited, editors: ['Ayşe Demir', 'Ali Ak'] }, 'harvard', { lang: 'en' }).text).toBe(
      'Demir, A. and Ak, A. (eds.) (2020) Derleme. Y.',
    )
    expect(formatCitation({ type: 'book', title: 'Derleme', authors: [], year: 2020, publisher: 'Y' }, 'harvard').text).toBe(
      'Derleme (2020) Y.',
    )
    expect(formatCitation({ type: 'book', title: 'X', authors: ['Tolkien, J.R.R.'], year: 2020 }, 'harvard').text).toBe(
      'Tolkien, J. R. R. (2020) X.',
    )
  })
})

describe('in-text citations', () => {
  it('APA: translated work uses both years and Turkish page label by default', () => {
    expect(formatInText(KANT, 'apa', '42').text).toBe('(Kant, 1781/1998, s. 42)')
    expect(formatInText(KANT, 'apa', { page: '42', lang: 'en' }).text).toBe('(Kant, 1781/1998, p. 42)')
    expect(formatInText(KANT, 'apa').text).toBe('(Kant, 1781/1998)')
  })

  it('APA: 2 authors use ampersand (en) or ve (tr); 3+ use et al. / vd.', () => {
    const two = { type: 'book', title: 'X', authors: ['Immanuel Kant', 'Georg Hegel'], year: 2001 } satisfies CitableSource
    expect(formatInText(two, 'apa', { lang: 'en' }).text).toBe('(Kant & Hegel, 2001)')
    expect(formatInText(two, 'apa').text).toBe('(Kant ve Hegel, 2001)')
    const three = { type: 'book', title: 'X', authors: ['Ahmet Yılmaz', 'Ayşe Demir', 'Mehmet Kaya'], year: 2019 } satisfies CitableSource
    expect(formatInText(three, 'apa').text).toBe('(Yılmaz vd., 2019)')
    expect(formatInText(three, 'apa', { lang: 'en' }).text).toBe('(Yılmaz et al., 2019)')
  })

  it('uses page ranges and t.y. when no year', () => {
    expect(formatInText(TURKISH_ARTICLE, 'apa', '45-67').text).toBe('(Demir, 2018, ss. 45–67)')
    expect(formatInText({ type: 'book', title: 'Notlar', authors: ['Ali Veli'] }, 'apa').text).toBe('(Veli, t.y.)')
  })

  it('falls back to the title when there is no author', () => {
    expect(formatInText({ type: 'book', title: 'Notlar', authors: [], year: 2020 }, 'apa').text).toBe('(Notlar, 2020)')
  })

  it('MLA, Chicago and Harvard use their own forms', () => {
    expect(formatInText(KANT, 'mla', { page: '42', lang: 'en' }).text).toBe('(Kant 42)')
    expect(formatInText(KANT, 'mla', '42').text).toBe('(Kant, s. 42)')
    expect(formatInText(KANT, 'chicago', { page: '42', lang: 'en' }).text).toBe('(Kant 1781/1998, 42)')
    expect(formatInText(KANT, 'chicago', '42').text).toBe('(Kant 1781/1998, s. 42)')
    const three = { type: 'book', title: 'X', authors: ['Immanuel Kant', 'Georg Hegel', 'Friedrich Schiller'], year: 2020 } satisfies CitableSource
    expect(formatInText(three, 'chicago', { lang: 'en' }).text).toBe('(Kant, Hegel, and Schiller 2020)')
    expect(formatInText(three, 'harvard', { lang: 'en' }).text).toBe('(Kant, Hegel and Schiller, 2020)')
    const four = { type: 'book', title: 'X', authors: ['A B', 'C D', 'E F', 'G H'], year: 2020 } satisfies CitableSource
    expect(formatInText(four, 'harvard', { lang: 'en' }).text).toBe('(B et al., 2020)')
  })
})

describe('style list and misc', () => {
  it('exposes the four styles with Turkish labels', () => {
    expect(CITATION_STYLES.map((s) => s.id)).toEqual(['apa', 'mla', 'chicago', 'harvard'])
    expect(CITATION_STYLES[0].label).toBe('APA 7')
    expect(CITATION_STYLES[2].label).toBe('Chicago (yazar-tarih)')
  })

  it('accepts a page number and ignores blank page strings', () => {
    expect(formatInText(KANT, 'apa', 42).text).toBe('(Kant, 1781/1998, s. 42)')
    expect(formatInText(KANT, 'apa', '  ').text).toBe('(Kant, 1781/1998)')
  })
})

describe('BibTeX', () => {
  it('builds a key with ASCII-folded Turkish family name, year and first title word', () => {
    expect(bibtexKey({ type: 'book', title: 'Huzur', authors: ['Ahmet Hamdi Tanpınar'], year: 1949 })).toBe('tanpinar1949huzur')
    expect(bibtexKey({ type: 'book', title: 'Saf Akıl Eleştirisi', authors: ['Immanuel Kant'], originalYear: 1781 })).toBe(
      'kant1781saf',
    )
  })

  it('writes a book entry with note for translator and original year', () => {
    expect(toBibTeX(KANT)).toBe(
      [
        '@book{kant1998saf,',
        '  author = {Kant, Immanuel},',
        '  title = {Saf Akıl Eleştirisi},',
        '  year = {1998},',
        '  publisher = {Say Yayınları},',
        '  address = {İstanbul},',
        '  note = {Translated by Hasan Ali Yücel; Original work published 1781}',
        '}',
      ].join('\n'),
    )
  })

  it('escapes special characters, converts page ranges and uses a custom key', () => {
    const out = toBibTeX(
      { type: 'article', title: 'Tom & Jerry 50%', authors: ['{Türk Dil Kurumu}'], journal: 'J', pages: '10-20', accessedAt: MAR_5_2024 },
      'custom1',
    )
    expect(out.startsWith('@article{custom1,')).toBe(true)
    expect(out).toContain('title = {Tom \\& Jerry 50\\%}')
    expect(out).toContain('author = {{Türk Dil Kurumu}}')
    expect(out).toContain('pages = {10--20}')
    expect(out).toContain('urldate = {2024-03-05}')
  })
})

describe('RIS', () => {
  it('writes tags in order with CRLF endings', () => {
    const out = toRIS(KANT)
    expect(out.split('\r\n')).toEqual([
      'TY  - BOOK',
      'AU  - Kant, Immanuel',
      'TI  - Saf Akıl Eleştirisi',
      'PY  - 1998',
      'PB  - Say Yayınları',
      'CY  - İstanbul',
      'N1  - Translated by Hasan Ali Yücel',
      'N1  - Original work published 1781',
      'ER  - ',
      '',
    ])
  })

  it('splits page ranges and writes DOI, access date and journal fields', () => {
    const out = toRIS({ ...TURKISH_ARTICLE, accessedAt: MAR_5_2024 })
    const lines = out.split(/\r?\n/)
    expect(lines).toContain('TY  - JOUR')
    expect(lines).toContain('JO  - Eğitim Dergisi')
    expect(lines).toContain('VL  - 12')
    expect(lines).toContain('IS  - 3')
    expect(lines).toContain('SP  - 45')
    expect(lines).toContain('EP  - 67')
    expect(lines).toContain('DO  - 10.1234/abc.5')
    expect(lines).toContain('Y2  - 2024/03/05')
  })
})
