import type { CSSProperties, ElementType, HTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'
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
