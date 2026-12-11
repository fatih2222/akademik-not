import { cx } from './cx'
import styles from './Button.module.css'

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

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
  return cx(styles.button, styles[variant], styles[size], block && styles.block)
}
