import { createContext, useContext } from 'react'
import type { PromptOptions } from './PromptDialog'

export interface ConfirmOptions {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'default' | 'danger'
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>
export type PromptFn = (options: PromptOptions) => Promise<string | null>

export const DialogsContext = createContext<{ confirm: ConfirmFn; prompt: PromptFn } | null>(null)

function useDialogs() {
  const ctx = useContext(DialogsContext)
  if (!ctx) throw new Error('useConfirm/usePrompt must be used inside <DialogsProvider>')
  return ctx
}

/** `if (await confirm({ title: 'Notu sil?', tone: 'danger', confirmLabel: 'Sil' })) ...` — replaces window.confirm. */
export const useConfirm = (): ConfirmFn => useDialogs().confirm
/** `const name = await prompt({ title: 'Yeni raf', label: 'Ad' })` -> string, or null when cancelled — replaces window.prompt. */
export const usePrompt = (): PromptFn => useDialogs().prompt
