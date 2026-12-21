/** Pure helpers for theme / UI-scale preferences. Keep in sync with the inline script in index.html. */
export type ThemePreference = 'light' | 'sepia' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'sepia' | 'dark'
export type UiScale = 'small' | 'normal' | 'large'

export interface Preferences {
  theme: ThemePreference
  scale: UiScale
}

export const PREFS_STORAGE_KEY = 'akademik-not:prefs'
export const DEFAULT_PREFERENCES: Preferences = { theme: 'system', scale: 'normal' }

export const THEME_LABELS: Record<ThemePreference, string> = {
  light: 'Açık',
  sepia: 'Sepya',
  dark: 'Koyu',
  system: 'Sistem',
}
export const THEME_OPTIONS: ThemePreference[] = ['light', 'sepia', 'dark', 'system']

export const SCALE_LABELS: Record<UiScale, string> = {
  small: 'Küçük',
  normal: 'Normal',
  large: 'Büyük',
}
export const SCALE_OPTIONS: UiScale[] = ['small', 'normal', 'large']

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#f4f3ef',
  sepia: '#f2eadb',
  dark: '#0e0f12',
}

export function loadPreferences(): Preferences {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) ?? '{}') as Partial<Preferences>
    return {
      theme: THEME_OPTIONS.includes(raw.theme as ThemePreference)
        ? (raw.theme as ThemePreference)
        : DEFAULT_PREFERENCES.theme,
      scale: SCALE_OPTIONS.includes(raw.scale as UiScale)
        ? (raw.scale as UiScale)
        : DEFAULT_PREFERENCES.scale,
    }
  } catch {
    return DEFAULT_PREFERENCES
  }
}

export function savePreferences(prefs: Preferences): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    /* storage unavailable: preference lasts for this session only */
  }
}

export function systemTheme(): 'light' | 'dark' {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function resolveTheme(theme: ThemePreference): ResolvedTheme {
  return theme === 'system' ? systemTheme() : theme
}

/** Writes data-theme / data-scale on <html> and updates <meta name="theme-color">. */
export function applyPreferences(prefs: Preferences): ResolvedTheme {
  const resolved = resolveTheme(prefs.theme)
  const root = document.documentElement
  const prevTheme = root.getAttribute('data-theme')
  const switching = prevTheme !== null && prevTheme !== resolved
  if (switching) root.classList.add('theme-switching')
  root.setAttribute('data-theme', resolved)
  root.setAttribute('data-scale', prefs.scale)
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLORS[resolved])
  if (switching) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        root.classList.remove('theme-switching')
      })
    })
  }
  return resolved
}
