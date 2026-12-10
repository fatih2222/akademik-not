import { READING_STATUS_LABELS, sourceStatus, type ReadingStatus, type Source } from '../../data'
import type { BadgeTone } from '../ui'

export const STATUS_TONES: Record<ReadingStatus, BadgeTone> = {
  'to-read': 'neutral',
  reading: 'primary',
  finished: 'success',
  abandoned: 'danger',
}

export const statusLabel = (s: Pick<Source, 'status'>) => READING_STATUS_LABELS[sourceStatus(s)]

const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })
export const formatDate = (ts: number) => dateFmt.format(new Date(ts))

export function authorsLine(s: Pick<Source, 'authors'>): string {
  return s.authors.join(', ')
}

/** "s. 42 / 300" or "s. 42" (empty when no page is known). */
export function pageProgressText(s: Pick<Source, 'currentPage' | 'totalPages'>): string {
  if (s.currentPage == null) return s.totalPages ? `${s.totalPages} sayfa` : ''
  return s.totalPages ? `s. ${s.currentPage} / ${s.totalPages}` : `s. ${s.currentPage}`
}

/** Citation label language: English for English-language sources, otherwise Turkish. */
export function citationLang(source: Pick<Source, 'language'>): 'tr' | 'en' {
  return source.language?.toLowerCase().startsWith('en') ? 'en' : 'tr'
}
