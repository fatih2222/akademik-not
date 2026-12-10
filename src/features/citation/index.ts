import type { CitationStyleInfo } from './types'

export type {
  CitableSource,
  CitationLang,
  CitationStyle,
  CitationStyleInfo,
  FormatCitationOptions,
  FormattedCitation,
  InTextOptions,
} from './types'
export { formatCitation, formatInText } from './styles'
export { bibtexKey, toBibTeX, toRIS } from './exporters'

export const CITATION_STYLES: readonly CitationStyleInfo[] = [
  { id: 'apa', label: 'APA 7' },
  { id: 'mla', label: 'MLA 9' },
  { id: 'chicago', label: 'Chicago (yazar-tarih)' },
  { id: 'harvard', label: 'Harvard' },
]
