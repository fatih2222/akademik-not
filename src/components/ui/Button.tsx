import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import { cx } from './cx'
import { Spinner } from './Spinner'
import { buttonClass } from './buttonClass'
import styles from './Button.module.css'

import type { ButtonVariant, ButtonSize } from './buttonClass'
export type { ButtonVariant, ButtonSize }

interface CommonProps {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Icon rendered before the label. */
  icon?: ReactNode
  /** Icon rendered after the label. */
  iconAfter?: ReactNode
  /** Stretch to the container width. */
  block?: boolean
}

export interface ButtonProps extends CommonProps, ButtonHTMLAttributes<HTMLButtonElement> {
  /** Shows a spinner and disables the button. */
  loading?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconAfter,
  block,
  loading,
  disabled,
  children,
  className,
  type = 'button',
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(buttonClass({ variant, size, block }), loading && styles.loading, className)}
    >
      {loading ? <Spinner size={16} label="Yükleniyor" /> : icon}
      {children != null && <span className={styles.label}>{children}</span>}
      {iconAfter}
    </button>
  )
}

export interface ButtonLinkProps extends CommonProps, LinkProps {}

/** A react-router <Link> that looks like a Button. */
export function ButtonLink({
  variant = 'secondary',
  size = 'md',
  icon,
  iconAfter,
  block,
  children,
  className,
  ...rest
}: ButtonLinkProps) {
  return (
    <Link {...rest} className={cx(buttonClass({ variant, size, block }), className)}>
      {icon}
      {children != null && <span className={styles.label}>{children}</span>}
      {iconAfter}
    </Link>
  )
}
