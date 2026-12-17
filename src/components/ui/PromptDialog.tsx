import { useState, type FormEvent } from 'react'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { Field } from './Field'
import { Input } from './Input'
import { Textarea } from './Textarea'

export interface PromptOptions {
  title: string
  message?: string
  /** Field label (default: "Değer"). */
  label?: string
  defaultValue?: string
  placeholder?: string
  confirmLabel?: string
  cancelLabel?: string
  multiline?: boolean
  /** Return an error message to block submit, or null/undefined if valid. */
  validate?: (value: string) => string | null | undefined
  /** Allow empty input (default false). */
  allowEmpty?: boolean
}

export interface PromptDialogProps extends PromptOptions {
  open: boolean
  onSubmit: (value: string) => void
  onCancel: () => void
}

/** Controlled text-input dialog. Prefer the promise API: `const prompt = usePrompt()`. */
export function PromptDialog(props: PromptDialogProps) {
  return props.open ? <PromptForm {...props} /> : null
}

function PromptForm({
  title,
  message,
  label = 'Değer',
  defaultValue = '',
  placeholder,
  confirmLabel = 'Tamam',
  cancelLabel = 'Vazgeç',
  multiline,
  validate,
  allowEmpty,
  onSubmit,
  onCancel,
}: PromptDialogProps) {
  const [value, setValue] = useState(defaultValue)
  const [error, setError] = useState<string | null>(null)

  function submit(e: FormEvent) {
    e.preventDefault()
    const v = value.trim()
    if (!v && !allowEmpty) return setError('Bu alan boş bırakılamaz.')
    const problem = validate?.(v)
    if (problem) return setError(problem)
    onSubmit(v)
  }

  return (
    <Dialog
      open
      onClose={onCancel}
      title={title}
      description={message}
      size="sm"
      variant="alert"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant="primary" type="submit" form="prompt-dialog-form">
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form id="prompt-dialog-form" onSubmit={submit}>
        <Field label={label} error={error} hideLabel={false}>
          {multiline ? (
            <Textarea
              data-autofocus=""
              value={value}
              placeholder={placeholder}
              onChange={(e) => {
                setValue(e.target.value)
                setError(null)
              }}
            />
          ) : (
            <Input
              data-autofocus=""
              value={value}
              placeholder={placeholder}
              onChange={(e) => {
                setValue(e.target.value)
                setError(null)
              }}
            />
          )}
        </Field>
      </form>
    </Dialog>
  )
}
