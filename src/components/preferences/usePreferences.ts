import { useContext } from 'react'
import { PreferencesContext, type PreferencesContextValue } from './preferencesContext'

/** Theme ("light"|"sepia"|"dark"|"system") and UI scale ("small"|"normal"|"large") preferences. */
export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext)
  if (!ctx) throw new Error('usePreferences must be used inside <PreferencesProvider>')
  return ctx
}
