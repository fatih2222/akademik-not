import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeftIcon, ChevronRightIcon } from './icons'
import styles from './Breadcrumbs.module.css'

export interface BreadcrumbItem {
  label: string
  /** Omit for the current page (last item). */
  to?: string
}

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Konum" className={styles.nav}>
      <ol className={styles.list}>
        {items.map((it, i) => (
          <Fragment key={`${it.label}-${i}`}>
            <li className={styles.item}>
              {it.to ? (
                <Link to={it.to} className={styles.link}>
                  {items.length === 1 && <ChevronLeftIcon size={16} aria-hidden="true" className={styles.back} />}
                  {it.label}
                </Link>
              ) : (
                <span aria-current="page" className={styles.current}>
                  {it.label}
                </span>
              )}
            </li>
            {i < items.length - 1 && (
              <li aria-hidden="true" className={styles.sep}>
                <ChevronRightIcon size={14} />
              </li>
            )}
          </Fragment>
        ))}
      </ol>
    </nav>
  )
}
