import type { Ref, TextareaHTMLAttributes } from 'react'
import { cx } from './cx'
import { useFieldProps } from './fieldContext'
import styles from './Form.module.css'

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean
  ref?: Ref<HTMLTextAreaElement>
}

export function Textarea({ invalid, className, rows = 4, ref, ...rest }: TextareaProps) {
  const f = useFieldProps({ id: rest.id, 'aria-describedby': rest['aria-describedby'], invalid })
  return (
    <textarea
      {...rest}
      ref={ref}
      rows={rows}
      id={f.id}
      aria-describedby={f['aria-describedby']}
      aria-invalid={f['aria-invalid']}
      required={rest.required ?? f.required}
      className={cx(styles.control, styles.textarea, className)}
    />
  )
}
