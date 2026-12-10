import type { InputHTMLAttributes, ReactNode, Ref } from 'react'
import { cx } from './cx'
import { useFieldProps } from './fieldContext'
import styles from './Form.module.css'

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  invalid?: boolean
  /** Icon/adornment rendered inside, on the left (e.g. a search icon). */
  leading?: ReactNode
  /** Adornment rendered inside, on the right. */
  trailing?: ReactNode
  ref?: Ref<HTMLInputElement>
}

export function Input({ invalid, leading, trailing, className, ref, ...rest }: InputProps) {
  const f = useFieldProps({ id: rest.id, 'aria-describedby': rest['aria-describedby'], invalid })
  return (
    <span className={cx(styles.inputWrap, className)}>
      {leading && <span className={cx(styles.adorn, styles.adornLeft)}>{leading}</span>}
      <input
        {...rest}
        ref={ref}
        id={f.id}
        aria-describedby={f['aria-describedby']}
        aria-invalid={f['aria-invalid']}
        required={rest.required ?? f.required}
        className={cx(styles.control, leading ? styles.padLeft : false, trailing ? styles.padRight : false)}
      />
      {trailing && <span className={cx(styles.adorn, styles.adornRight)}>{trailing}</span>}
    </span>
  )
}
