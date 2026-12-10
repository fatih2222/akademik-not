import { IconButton, MonitorIcon, MoonIcon, SegmentedControl, SunIcon, type SegmentedOption } from '../ui'
import { BookOpenIcon } from '../ui/icons'
import { SCALE_LABELS, SCALE_OPTIONS, THEME_LABELS, THEME_OPTIONS, type ThemePreference, type UiScale } from './preferences'
import { usePreferences } from './usePreferences'

const ICONS: Record<ThemePreference, typeof SunIcon> = {
  light: SunIcon,
  sepia: BookOpenIcon,
  dark: MoonIcon,
  system: MonitorIcon,
}

interface ThemeSwitcherProps {
  /** Show icons next to the labels. */
  icons?: boolean
  /** Single icon button that cycles through themes (for the collapsed sidebar rail). */
  compact?: boolean
  size?: 'sm' | 'md'
}

/** Açık / Sepya / Koyu / Sistem switcher bound to usePreferences(). */
export function ThemeSwitcher({ icons, compact, size = 'sm' }: ThemeSwitcherProps) {
  const { theme, setTheme } = usePreferences()
  if (compact) {
    const Glyph = ICONS[theme]
    const next = THEME_OPTIONS[(THEME_OPTIONS.indexOf(theme) + 1) % THEME_OPTIONS.length]
    return (
      <IconButton
        label={`Tema: ${THEME_LABELS[theme]} (değiştir: ${THEME_LABELS[next]})`}
        icon={<Glyph size={18} />}
        onClick={() => setTheme(next)}
      />
    )
  }
  const options: SegmentedOption<ThemePreference>[] = THEME_OPTIONS.map((t) => {
    const Glyph = ICONS[t]
    return { value: t, label: THEME_LABELS[t], icon: icons ? <Glyph size={14} aria-hidden="true" /> : undefined }
  })
  return <SegmentedControl aria-label="Tema" options={options} value={theme} onChange={setTheme} size={size} block />
}

/** Küçük / Normal / Büyük interface-size switcher bound to usePreferences(). */
export function ScaleSwitcher({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const { scale, setScale } = usePreferences()
  return (
    <SegmentedControl<UiScale>
      aria-label="Yazı boyutu"
      options={SCALE_OPTIONS.map((s) => ({ value: s, label: SCALE_LABELS[s] }))}
      value={scale}
      onChange={setScale}
      size={size}
    />
  )
}
