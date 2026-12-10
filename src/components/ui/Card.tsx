import type { HTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from './cx'
import styles from './Card.module.css'

interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Render the whole card as a router link (adds hover/focus affordances). */
  to?: string
  /** Hover affordance for cards that are clickable via their own handler. */
  interactive?: boolean
  padding?: 'none' | 'sm' | 'md' | 'lg'
  as?: 'div' | 'section' | 'article' | 'li'
  children: ReactNode
}

/** Paper-like surface. <Card to="/notes/1"> for clickable cards. */
export function Card({ to, interactive, padding = 'md', as = 'div', className, children, ...rest }: CardProps) {
  const cls = cx(styles.card, styles[`pad-${padding}`], (to || interactive) && styles.interactive, className)
  if (to) {
    return (
      <Link to={to} className={cls} {...(rest as object)}>
        {children}
      </Link>
    )
  }
  const Tag = as
  return (
    <Tag className={cls} {...rest}>
      {children}
    </Tag>
  )
}
