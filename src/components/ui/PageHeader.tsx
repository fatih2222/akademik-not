import type { ReactNode } from 'react'
import { Breadcrumbs, type BreadcrumbItem } from './Breadcrumbs'
import styles from './PageHeader.module.css'

interface PageHeaderProps {
  title: ReactNode
  subtitle?: ReactNode
  breadcrumbs?: BreadcrumbItem[]
  /** Buttons etc., right-aligned (wraps below on narrow screens). */
  actions?: ReactNode
  /** Small element before the title (icon, BookCover...). */
  leading?: ReactNode
  /** Extra row under the subtitle (badges, meta). */
  meta?: ReactNode
}

export function PageHeader({ title, subtitle, breadcrumbs, actions, leading, meta }: PageHeaderProps) {
  return (
    <header className={styles.header}>
      {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
      <div className={styles.row}>
        {leading && <div className={styles.leading}>{leading}</div>}
        <div className={styles.text}>
          <h1 className={styles.title} title={typeof title === 'string' ? title : undefined}>
            {title}
          </h1>
          {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          {meta && <div className={styles.meta}>{meta}</div>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </header>
  )
}
