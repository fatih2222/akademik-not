import { Button } from './Button'
import { Dialog } from './Dialog'

export interface ConfirmDialogProps {
  open: boolean
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  /** "danger" colors the confirm button red and focuses Cancel first. */
  tone?: 'default' | 'danger'
  onConfirm: () => void
  onCancel: () => void
}

/** Controlled confirmation dialog. Prefer the promise API: `const confirm = useConfirm()`. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Onayla',
  cancelLabel = 'Vazgeç',
  tone = 'default',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const danger = tone === 'danger'
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      description={message}
      size="sm"
      alert
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} data-autofocus={danger ? '' : undefined}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} data-autofocus={danger ? undefined : ''}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  )
}
