import type { CitationStyle } from '../../features/citation'
import { usePersistentState } from './usePersistentState'

const KEY = 'akademik-not:citation-style'
const STYLES: CitationStyle[] = ['apa', 'mla', 'chicago', 'harvard']
const isStyle = (v: unknown): v is CitationStyle => STYLES.includes(v as CitationStyle)

/** Selected citation style, remembered across sessions. */
export function useCitationStyle(): [CitationStyle, (s: CitationStyle) => void] {
  return usePersistentState<CitationStyle>(KEY, 'apa', 'local', isStyle)
}

/** Non-hook read of the remembered style (e.g. inside click handlers). */
export function readCitationStyle(): CitationStyle {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return isStyle(v) ? v : 'apa'
  } catch {
    return 'apa'
  }
}
