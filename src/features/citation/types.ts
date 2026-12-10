/**
 * Structural input type for citations. Declared locally on purpose: the data
 * layer may add these optional fields to Source later, and this module must
 * not depend on src/data.
 */
export interface CitableSource {
  type: 'book' | 'pdf' | 'article' | 'other'
  title: string
  subtitle?: string
  /** Display strings: "Immanuel Kant", "Kant, Immanuel", or a corporate name. Wrap corporate names in braces: "{Türk Dil Kurumu}". */
  authors: string[]
  editors?: string[]
  translators?: string[]
  year?: number
  /** Year of the original work when this edition is a translation/reprint. */
  originalYear?: number
  publisher?: string
  city?: string
  edition?: string
  journal?: string
  volume?: string
  issue?: string
  pages?: string
  doi?: string
  url?: string
  /** Access date as epoch milliseconds. */
  accessedAt?: number
  isbn?: string
  language?: string
}

export type CitationStyle = 'apa' | 'mla' | 'chicago' | 'harvard'
export type CitationLang = 'tr' | 'en'

export interface FormattedCitation {
  text: string
  html: string
}

export interface FormatCitationOptions {
  /** Accepted for signature symmetry; the reference list never shows a pinpoint page. */
  page?: string | number
  /** Labels and month names language. Defaults to 'tr'. */
  lang?: CitationLang
}

export interface InTextOptions {
  page?: string | number
  lang?: CitationLang
}

export interface CitationStyleInfo {
  id: CitationStyle
  label: string
}
