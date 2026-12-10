import { createContext, useContext } from 'react'

export interface FieldContextValue {
  id: string
  describedBy?: string
  invalid: boolean
  required: boolean
}

export const FieldContext = createContext<FieldContextValue | null>(null)

/** Returns id / aria wiring supplied by an enclosing <Field>, if any. */
export function useFieldProps(own: { id?: string; 'aria-describedby'?: string; invalid?: boolean }) {
  const f = useContext(FieldContext)
  const describedBy = [own['aria-describedby'], f?.describedBy].filter(Boolean).join(' ') || undefined
  const invalid = own.invalid ?? f?.invalid ?? false
  return {
    id: own.id ?? f?.id,
    'aria-describedby': describedBy,
    'aria-invalid': invalid || undefined,
    invalid,
    required: f?.required,
  }
}
