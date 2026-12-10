import { useState } from 'react'

export interface NoteEditorProps {
  value: unknown
  onChange: (value: unknown, plainText: string) => void
  placeholder?: string
}

function textOf(value: unknown): string {
  if (value && typeof value === 'object' && (value as { type?: unknown }).type === 'plain') {
    const t = (value as { text?: unknown }).text
    return typeof t === 'string' ? t : ''
  }
  return ''
}

/** PLACEHOLDER: plain textarea. Replaced by the TipTap editor. */
export function NoteEditor({ value, onChange, placeholder }: NoteEditorProps) {
  const [text, setText] = useState(() => textOf(value))
  return (
    <textarea
      value={text}
      placeholder={placeholder}
      rows={14}
      style={{
        width: '100%',
        font: 'inherit',
        padding: 'var(--space-3)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-md)',
        background: 'var(--color-surface)',
        color: 'var(--color-text)',
        resize: 'vertical',
      }}
      onChange={(e) => {
        setText(e.target.value)
        onChange({ type: 'plain', text: e.target.value }, e.target.value)
      }}
    />
  )
}
