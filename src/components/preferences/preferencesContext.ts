import { createContext } from 'react'
import type { Preferences, ResolvedTheme, ThemePreference, UiScale } from './preferences'

export interface PreferencesContextValue extends Preferences {
  /** The theme actually applied ("system" resolved to light/dark). */
  resolvedTheme: ResolvedTheme
  setTheme: (theme: ThemePreference) => void
  setScale: (scale: UiScale) => void
}

export const PreferencesContext = createContext<PreferencesContextValue | null>(null)
