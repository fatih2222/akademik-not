import type { Ref, SelectHTMLAttributes } from 'react'
import { cx } from './cx'
import { useFieldProps } from './fieldContext'
import { ChevronDownIcon } from './icons'
import styles from './Form.module.css'

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean
  ref?: Ref<HTMLSelectElement>
}

/** Native <select> (best on touch devices) with a consistent look. Pass <option>s as children. */
export function Select({ invalid, className, children, ref, ...rest }: SelectProps) {
  const f = useFieldProps({ id: rest.id, 'aria-describedby': rest['aria-describedby'], invalid })
  return (
    <span className={cx(styles.inputWrap, className)}>
      <select
        {...rest}
        ref={ref}
        id={f.id}
        aria-describedby={f['aria-describedby']}
        aria-invalid={f['aria-invalid']}
        required={rest.required ?? f.required}
        className={cx(styles.control, styles.select)}
      >
        {children}
      </select>
      <span className={cx(styles.adorn, styles.adornRight, styles.chevron)}>
        <ChevronDownIcon size={16} aria-hidden="true" />
      </span>
    </span>
  )
}
