import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './cx'
import { Badge } from './Badge'
import styles from './Tabs.module.css'

export interface TabItem {
  id: string
  label: ReactNode
  /** Optional count badge. */
  count?: number
  /** Panel content, rendered only while the tab is active. */
  content?: ReactNode
}

interface TabsProps {
  tabs: TabItem[]
  value: string
  onChange: (id: string) => void
  'aria-label': string
  className?: string
}

/** Controlled tabs with roving tabindex and arrow-key navigation. */
export function Tabs({ tabs, value, onChange, className, ...rest }: TabsProps) {
  const uid = useId()
  const refs = useRef<Array<HTMLButtonElement | null>>([])

  function onKeyDown(e: KeyboardEvent, index: number) {
    let next = index
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = tabs.length - 1
    else return
    e.preventDefault()
    onChange(tabs[next].id)
    refs.current[next]?.focus()
  }

  const active = tabs.find((t) => t.id === value)
  return (
    <div className={className}>
      <div role="tablist" aria-label={rest['aria-label']} className={styles.list}>
        {tabs.map((t, i) => {
          const selected = t.id === value
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[i] = el
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`${uid}-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              className={cx(styles.tab, selected && styles.selected)}
              onClick={() => onChange(t.id)}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              {t.label}
              {t.count != null && (
                <Badge count size="sm" tone={selected ? 'primary' : 'neutral'}>
                  {t.count}
                </Badge>
              )}
            </button>
          )
        })}
      </div>
      {active?.content !== undefined && (
        <div role="tabpanel" id={`${uid}-panel-${active.id}`} aria-labelledby={`${uid}-tab-${active.id}`} className={styles.panel}>
          {active.content}
        </div>
      )}
    </div>
  )
}
