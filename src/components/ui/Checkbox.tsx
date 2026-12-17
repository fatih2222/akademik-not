import type { InputHTMLAttributes, ReactNode, Ref } from 'react'
import { cx } from './cx'
import { useFieldProps } from './fieldContext'
import { CheckIcon } from './icons'
import styles from './Checkbox.module.css'

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label: ReactNode
  description?: ReactNode
  ref?: Ref<HTMLInputElement>
}

export function Checkbox({ label, description, className, ref, ...rest }: CheckboxProps) {
  const f = useFieldProps({ id: rest.id, 'aria-describedby': rest['aria-describedby'] })
  return (
    <label className={cx(styles.row, rest.disabled && styles.disabled, className)}>
      <span className={styles.box}>
        <input {...rest} ref={ref} id={f.id} aria-describedby={f['aria-describedby']} type="checkbox" className={styles.input} />
        <span className={styles.mark} aria-hidden="true">
          <CheckIcon size={13} strokeWidth={3.25} />
        </span>
      </span>
      <span className={styles.text}>
        <span>{label}</span>
        {description && <span className={styles.desc}>{description}</span>}
      </span>
    </label>
  )
}
