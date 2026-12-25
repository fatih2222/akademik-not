import { describe, expect, it } from 'vitest'
import {
  buildSnippet,
  foldTurkish,
  foldWithMap,
  highlight,
  parseQuery,
  textContainsPhrase,
  tokenize,
} from './text'

const hits = (segs: { text: string; hit: boolean }[]) => segs.filter((s) => s.hit).map((s) => s.text)
const join = (segs: { text: string }[]) => segs.map((s) => s.text).join('')

describe('foldTurkish', () => {
  it('maps all dotted/dotless I variants together', () => {
    const variants = ['Işık', 'ışık', 'ISIK', 'isik', 'IŞIK', 'Isık', 'ışik']
    for (const v of variants) expect(foldTurkish(v)).toBe('isik')
  })
  it('handles İ and I with the Turkish locale', () => {
    expect(foldTurkish('İSTANBUL')).toBe('istanbul')
    expect(foldTurkish('ISPARTA')).toBe('isparta')
    expect(foldTurkish('İstanbul')).toBe(foldTurkish('istanbul'))
  })
  it('folds ç ğ ö ş ü in both cases', () => {
    expect(foldTurkish('ÇĞÖŞÜçğöşü')).toBe('cgosucgosu')
    expect(foldTurkish('Çiçek Göğüs Öğrenci Şişe Üzüm')).toBe('cicek gogus ogrenci sise uzum')
  })
  it('strips other combining diacritics', () => {
    expect(foldTurkish('café')).toBe('cafe')
    expect(foldTurkish('cafe\u0301')).toBe('cafe')
    expect(foldTurkish('Âlem Hükûmet')).toBe('alem hukumet')
  })
  it('is idempotent', () => {
    const s = 'Kant\'ın Saf Aklın Eleştirisi, ÇOK ŞEY'
    expect(foldTurkish(foldTurkish(s))).toBe(foldTurkish(s))
  })
})

describe('tokenize', () => {
  it('splits on whitespace and punctuation', () => {
    expect(tokenize('Merhaba, dünya! (test) a-b')).toEqual(['merhaba', 'dunya', 'test', 'a', 'b'])
  })
  it('splits on apostrophes so Kant\'ın matches kant', () => {
    expect(tokenize("Kant'ın")).toEqual(['kant', 'in'])
    expect(tokenize('Kant’ın Aklı')).toEqual(['kant', 'in', 'akli'])
  })
  it('keeps numbers', () => {
    expect(tokenize('s. 42, 1789')).toEqual(['s', '42', '1789'])
  })
})

describe('parseQuery', () => {
  it('extracts free terms and quoted phrases', () => {
    expect(parseQuery('kant "saf akıl" Eleştiri')).toEqual({ terms: ['kant', 'elestiri'], phrases: ['saf akil'] })
  })
  it('handles curly quotes and unbalanced quotes', () => {
    expect(parseQuery('“Işık Hızı”').phrases).toEqual(['isik hizi'])
    expect(parseQuery('kant "saf').terms).toEqual(['kant', 'saf'])
  })
  it("drops apostrophe suffixes of free terms (Kant'ın -> kant) while keeping Kur'an intact", () => {
    expect(parseQuery("Kant'ın").terms).toEqual(['kant'])
    expect(parseQuery('Kant’ta saf').terms).toEqual(['kant', 'saf'])
    expect(parseQuery("Kur'an").terms).toEqual(['kur', 'an'])
    expect(parseQuery("Kur'an'ın").terms).toEqual(['kur', 'an'])
    expect(parseQuery('Kur’an’da').terms).toEqual(['kur', 'an'])
  })
  it('drops single letters but keeps digits', () => {
    expect(parseQuery('a kant 5').terms).toEqual(['kant', '5'])
  })
})

describe('foldWithMap', () => {
  it('maps folded positions back to the original', () => {
    const { folded, starts } = foldWithMap('İşÇ')
    expect(folded).toBe('isc')
    expect(starts).toEqual([0, 1, 2])
  })
  it('handles decomposed diacritics and astral chars', () => {
    const s = 'e\u0301a😀b'
    const { folded, starts } = foldWithMap(s)
    expect(folded.startsWith('ea')).toBe(true)
    expect(starts[0]).toBe(0)
    expect(starts[1]).toBe(2)
    expect(s[starts[folded.length - 1]]).toBe('b')
  })
})

describe('highlight', () => {
  it('marks matches on the original text across Turkish variants', () => {
    const segs = highlight('Işık hızı ve IŞIK', { terms: ['isik'] })
    expect(hits(segs)).toEqual(['Işık', 'IŞIK'])
    expect(join(segs)).toBe('Işık hızı ve IŞIK')
  })
  it('matches prefixes and splits apostrophes', () => {
    const segs = highlight("Kant'ın eseri kantin", { terms: ['kant'] })
    expect(hits(segs)).toEqual(['Kant', 'kantin'])
  })
  it('highlights phrases', () => {
    const segs = highlight('Saf Akıl, saf  akıl ve saf bir akıl', { terms: [], phrases: ['saf akil'] })
    expect(hits(segs)).toEqual(['Saf Akıl', 'saf  akıl'])
  })
  it('never alters the text', () => {
    const t = '<b>x</b> & "ÇAĞ"'
    expect(join(highlight(t, { terms: ['cag'] }))).toBe(t)
  })
})

describe('buildSnippet', () => {
  const long = 'Lorem ipsum dolor sit amet. '.repeat(20) + 'Burada ÇİÇEK kelimesi geçiyor ve devam ediyor. ' + 'Son söz. '.repeat(20)
  it('centers around the first match with ellipses', () => {
    const sn = buildSnippet(long, { terms: ['cicek'] }, 160)
    expect(sn.hasHit).toBe(true)
    expect(hits(sn.segments)).toEqual(['ÇİÇEK'])
    const txt = join(sn.segments)
    expect(txt.startsWith('…')).toBe(true)
    expect(txt.endsWith('…')).toBe(true)
    expect(txt.length).toBeLessThan(230)
  })
  it('returns the beginning when nothing matches', () => {
    const sn = buildSnippet(long, { terms: ['yokboyle'] }, 160)
    expect(sn.hasHit).toBe(false)
    expect(join(sn.segments).startsWith('Lorem')).toBe(true)
  })
  it('handles empty text', () => {
    expect(buildSnippet('', { terms: ['x'] }).segments).toEqual([])
  })
})

describe('textContainsPhrase', () => {
  it('matches folded phrases ignoring case, punctuation and spacing', () => {
    expect(textContainsPhrase('Kant, Saf  Aklın Eleştirisi', 'saf aklin')).toBe(true)
    expect(textContainsPhrase('SAF, AKLIN', 'saf aklin')).toBe(true)
    expect(textContainsPhrase('akıl saf', 'saf akil')).toBe(false)
  })
  it('requires adjacency', () => {
    expect(textContainsPhrase('saf bir akıl', 'saf akil')).toBe(false)
  })
})
