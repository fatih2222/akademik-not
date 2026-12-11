import { useState, type FormEvent } from 'react'
import { COLLECTION_COLORS } from '../../lib/colors'
import { Button, CheckIcon, Dialog, Field, Input, cx } from '../ui'
import styles from './ShelfDialog.module.css'

interface Props {
  open: boolean
  mode: 'create' | 'edit'
  initial?: { name: string; color: string }
  /** Existing shelf names (lower-cased by the caller is not required), excluding the one being edited. */
  takenNames: string[]
  onClose: () => void
  onSubmit: (value: { name: string; color: string }) => void | Promise<void>
}

/** Create / rename / recolor a shelf. */
export function ShelfDialog(props: Props) {
  return props.open ? <ShelfForm {...props} /> : null
}

function ShelfForm({ mode, initial, takenNames, onClose, onSubmit }: Props) {
  const [name, setName] = useState(initial?.name ?? '')
  const [color, setColor] = useState(initial?.color ?? COLLECTION_COLORS[0])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const n = name.trim().replace(/\s+/g, ' ')
    if (!n) return setError('Raf adı boş bırakılamaz.')
    if (takenNames.some((t) => t.toLocaleLowerCase('tr') === n.toLocaleLowerCase('tr'))) {
      return setError('Bu adla bir raf zaten var.')
    }
    setBusy(true)
    try {
      await onSubmit({ name: n, color })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={mode === 'create' ? 'Yeni raf' : 'Rafı düzenle'}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="primary" type="submit" form="shelf-dialog-form" loading={busy}>
            {mode === 'create' ? 'Oluştur' : 'Kaydet'}
          </Button>
        </>
      }
    >
      <form id="shelf-dialog-form" onSubmit={submit} className={styles.form}>
        <Field label="Raf adı" error={error} required>
          <Input
            data-autofocus=""
            value={name}
            placeholder="Örn. Siyaset felsefesi"
            maxLength={80}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
          />
        </Field>
        <div role="radiogroup" aria-label="Raf rengi" className={styles.colors}>
          {(initial && !COLLECTION_COLORS.includes(initial.color) ? [initial.color, ...COLLECTION_COLORS] : COLLECTION_COLORS).map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={c === color}
              aria-label={`Renk ${c}`}
              className={cx(styles.swatch, c === color && styles.on)}
              style={{ background: c }}
              onClick={() => setColor(c)}
            >
              {c === color && <CheckIcon size={16} strokeWidth={3} aria-hidden="true" />}
            </button>
          ))}
        </div>
      </form>
    </Dialog>
  )
}
