import { describe, expect, it } from 'vitest'
import { trEditionLabel, trLocativeSuffix, trYearLocative } from './text'

describe('trYearLocative', () => {
  it.each([
    [1964, "1964'te"],
    [1965, "1965'te"],
    [1970, "1970'te"],
    [1980, "1980'de"],
    [2000, "2000'de"],
    [1923, "1923'te"],
    [1781, "1781'de"],
    [1906, "1906'da"],
    [1990, "1990'da"],
    [1960, "1960'ta"],
    [1900, "1900'de"],
    [1999, "1999'da"],
    [2010, "2010'da"],
    [1920, "1920'de"],
  ])('%i', (year, expected) => expect(trYearLocative(year)).toBe(expected))

  it('suffix alone', () => expect(trLocativeSuffix(1940)).toBe('ta'))
})

describe('trEditionLabel', () => {
  it.each([
    ['5', '5. baskı'],
    ['5.', '5. baskı'],
    ['5. baskı', '5. baskı'],
    ['5 baskı', '5. baskı'],
    [' 5. Baskı ', '5. baskı'],
    ['Genişletilmiş', 'Genişletilmiş baskı'],
  ])('%s', (input, expected) => expect(trEditionLabel(input)).toBe(expected))
})
