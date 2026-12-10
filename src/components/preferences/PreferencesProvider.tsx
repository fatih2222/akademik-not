import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  applyPreferences,
  loadPreferences,
  savePreferences,
  systemTheme,
  type Preferences,
  type ThemePreference,
  type UiScale,
} from './preferences'
import { PreferencesContext, type PreferencesContextValue } from './preferencesContext'

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Preferences>(loadPreferences)
  const [system, setSystem] = useState(systemTheme)

  // Follow the OS while the preference is "system".
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystem(mq.matches ? 'dark' : 'light')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    applyPreferences(prefs)
  }, [prefs, system])

  const update = useCallback((patch: Partial<Preferences>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch }
      savePreferences(next)
      return next
    })
  }, [])

  const value = useMemo<PreferencesContextValue>(
    () => ({
      ...prefs,
      resolvedTheme: prefs.theme === 'system' ? system : prefs.theme,
      setTheme: (theme: ThemePreference) => update({ theme }),
      setScale: (scale: UiScale) => update({ scale }),
    }),
    [prefs, system, update],
  )

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}
