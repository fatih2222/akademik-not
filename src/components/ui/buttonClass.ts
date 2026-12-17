import { cx } from './cx'
import styles from './Button.module.css'

/**
 * iOS-style button roles:
 * - primary: filled (system blue)     - tinted / soft: primary-soft fill + blue text
 * - secondary: grey fill              - ghost: no chrome, label color
 * - plain: no chrome, blue text       - danger: filled red
 * - danger-plain: no chrome, red text (destructive secondary actions)
 */
export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'tinted' | 'ghost' | 'plain' | 'danger' | 'danger-plain'
export type ButtonSize = 'sm' | 'md' | 'lg'

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'primary',
  secondary: 'secondary',
  soft: 'tinted',
  tinted: 'tinted',
  ghost: 'ghost',
  plain: 'plain',
  danger: 'danger',
  'danger-plain': 'dangerPlain',
}

/** Class names of a Button, for styling other elements (e.g. <a>) like buttons. */
export function buttonClass({
  variant = 'secondary',
  size = 'md',
  block,
}: {
  variant?: ButtonVariant
  size?: ButtonSize
  block?: boolean
}) {
  return cx(styles.button, styles[VARIANT_CLASS[variant]], styles[size], block && styles.block)
}
