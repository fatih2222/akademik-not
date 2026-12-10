import type { LucideIcon } from './icons'

interface IconProps {
  /** One of the icons exported from `ui/icons` (e.g. `SearchIcon`). */
  icon: LucideIcon
  size?: number
  strokeWidth?: number
  className?: string
  /** Provide a label only if the icon conveys meaning on its own; otherwise it is hidden from AT. */
  label?: string
}

/** Consistent icon wrapper: <Icon icon={SearchIcon} size={18} />. */
export function Icon({ icon: Glyph, size = 18, strokeWidth = 1.75, className, label }: IconProps) {
  return (
    <Glyph
      size={size}
      strokeWidth={strokeWidth}
      className={className}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      focusable="false"
    />
  )
}
