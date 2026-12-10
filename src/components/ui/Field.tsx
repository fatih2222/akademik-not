import { useId, type ReactNode } from 'react'
import { cx } from './cx'
import { FieldContext } from './fieldContext'
import styles from './Form.module.css'

interface FieldProps {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  required?: boolean
  /** Visually hide the label (it stays available to screen readers). */
  hideLabel?: boolean
  className?: string
  /** One form control (Input, Textarea, Select, Checkbox...) — it is wired automatically. */
  children: ReactNode
}

/** Label + control + hint/error. id, aria-describedby and aria-invalid are wired through context. */
export function Field({ label, hint, error, required, hideLabel, className, children }: FieldProps) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined
  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error), required: Boolean(required) }}>
      <div className={cx(styles.field, className)}>
        <label htmlFor={id} className={cx(styles.label, hideLabel && 'sr-only')}>
          {label}
          {required && (
            <span className={styles.req} aria-hidden="true">
              {' '}
              *
            </span>
          )}
        </label>
        {children}
        {hint && (
          <p id={hintId} className={styles.hint}>
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  )
}
