import { useId, type CSSProperties, type ElementType, type HTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from './cx'
import { ChevronRightIcon } from './icons'
import styles from './LayoutHelpers.module.css'

interface PageProps extends HTMLAttributes<HTMLDivElement> {
  /** narrow = 720px (reading/forms), default = 920px, wide = 1200px (shelves), full = no max. */
  width?: 'narrow' | 'default' | 'wide' | 'full'
  children: ReactNode
}

/** Page container with consistent gutters. Use as the root of every page. */
export function Page({ width = 'default', className, children, ...rest }: PageProps) {
  return (
    <div className={cx(styles.page, styles[`w-${width}`], className)} {...rest}>
      {children}
    </div>
  )
}

interface SectionProps {
  title?: ReactNode
  description?: ReactNode
  /** Right-aligned header controls. */
  actions?: ReactNode
  /** Heading element level (default h2). */
  as?: 'h2' | 'h3'
  children: ReactNode
  className?: string
}

/** Titled block of a page ("Son notlar", "Raflar"...). */
export function Section({ title, description, actions, as: H = 'h2', children, className }: SectionProps) {
  return (
    <section className={cx(styles.section, className)}>
      {(title || actions) && (
        <div className={styles.sectionHead}>
          <div>
            {title && <H className={styles.sectionTitle}>{title}</H>}
            {description && <p className={styles.sectionDesc}>{description}</p>}
          </div>
          {actions && <div className={styles.sectionActions}>{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

interface SplitPaneProps {
  /** Left/primary pane (e.g. list, PDF). */
  start: ReactNode
  /** Right/secondary pane (e.g. notes, details). */
  end: ReactNode
  /** Width of the end pane in px on wide screens (default 360). */
  endWidth?: number
  className?: string
}

/** Two-column layout that stacks below 900px viewport width. */
export function SplitPane({ start, end, endWidth = 360, className }: SplitPaneProps) {
  const style = { '--split-end': `${endWidth}px` } as CSSProperties
  return (
    <div className={cx(styles.split, className)} style={style}>
      <div className={styles.splitStart}>{start}</div>
      <div className={styles.splitEnd}>{end}</div>
    </div>
  )
}

interface GridProps {
  /** Minimum item width in px; columns auto-fill. Default 220 (cards); use ~140 for book covers. */
  minItemWidth?: number
  gap?: 'sm' | 'md' | 'lg'
  as?: ElementType
  children: ReactNode
  className?: string
}

/** Responsive auto-fill grid: shelves of BookCovers, collection cards, etc. */
export function Grid({ minItemWidth = 220, gap = 'md', as: Tag = 'div', children, className }: GridProps) {
  return (
    <Tag className={cx(styles.grid, styles[`gap-${gap}`], className)} style={{ '--grid-min': `${minItemWidth}px` } as CSSProperties}>
      {children}
    </Tag>
  )
}

/** Vertical flow with consistent gap. */
export function Stack({ gap = 'md', children, className }: { gap?: 'sm' | 'md' | 'lg'; children: ReactNode; className?: string }) {
  return <div className={cx(styles.stack, styles[`gap-${gap}`], className)}>{children}</div>
}

interface ListProps {
  /** Small grouped-section header above the card ("GÖRÜNÜM"). */
  header?: ReactNode
  /** Muted explanatory text under the card. */
  footer?: ReactNode
  /** Accessible name when there is no visible header. */
  'aria-label'?: string
  children: ReactNode
  className?: string
}

/**
 * iOS Settings-style inset grouped list: a rounded white card of `ListRow`s with inset hairline
 * separators, optional section header and footer.
 */
export function List({ header, footer, children, className, ...rest }: ListProps) {
  const headId = useId()
  return (
    <section className={cx(styles.listSection, className)}>
      {header && (
        <h3 id={headId} className={styles.listHeader}>
          {header}
        </h3>
      )}
      <ul className={styles.list} aria-labelledby={header ? headId : undefined} aria-label={header ? undefined : rest['aria-label']}>
        {children}
      </ul>
      {footer && <p className={styles.listFooter}>{footer}</p>}
    </section>
  )
}

interface ListRowProps {
  title: ReactNode
  /** Second line, muted. */
  subtitle?: ReactNode
  /** Leading icon; shown in a tinted rounded square like Settings. */
  icon?: ReactNode
  /** Background of the icon square (any CSS color/token); default primary. */
  iconColor?: string
  /** Trailing muted value ("Açık", "3 kitap"). */
  detail?: ReactNode
  /** Trailing control (Switch track, Badge...). Rendered after `detail`. */
  trailing?: ReactNode
  /** Router link target; the whole row becomes a link. */
  to?: string
  onClick?: () => void
  /** Show a disclosure chevron (default: true for `to` / `onClick`). */
  chevron?: boolean
  /** Red title (destructive row such as "Tümünü sil"). */
  danger?: boolean
  disabled?: boolean
  className?: string
}

/** One row of a `List`. Tappable when it has `to` or `onClick`. */
export function ListRow({
  title,
  subtitle,
  icon,
  iconColor,
  detail,
  trailing,
  to,
  onClick,
  chevron,
  danger,
  disabled,
  className,
}: ListRowProps) {
  const tappable = Boolean(to || onClick)
  const showChevron = chevron ?? tappable
  const inner = (
    <>
      {icon && (
        <span
          className={styles.rowIcon}
          style={iconColor ? ({ '--row-icon-bg': iconColor } as CSSProperties) : undefined}
          aria-hidden="true"
        >
          {icon}
        </span>
      )}
      <span className={styles.rowBody}>
        <span className={styles.rowText}>
          <span className={styles.rowTitle}>{title}</span>
          {subtitle && <span className={styles.rowSubtitle}>{subtitle}</span>}
        </span>
        {detail != null && <span className={styles.rowDetail}>{detail}</span>}
        {trailing}
        {showChevron && <ChevronRightIcon size={18} className={styles.rowChevron} aria-hidden="true" />}
      </span>
    </>
  )
  const cls = cx(styles.row, tappable && styles.rowTappable, danger && styles.rowDanger, disabled && styles.rowDisabled, icon ? styles.rowHasIcon : false)
  return (
    <li className={cx(styles.rowItem, className)}>
      {to && !disabled ? (
        <Link to={to} className={cls} onClick={onClick}>
          {inner}
        </Link>
      ) : onClick ? (
        <button type="button" className={cls} onClick={onClick} disabled={disabled}>
          {inner}
        </button>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  )
}
