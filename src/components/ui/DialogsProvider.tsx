import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from './ConfirmDialog'
import { DialogsContext, type ConfirmFn, type ConfirmOptions, type PromptFn } from './dialogsContext'
import { PromptDialog, type PromptOptions } from './PromptDialog'

type Active =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: 'prompt'; options: PromptOptions; resolve: (v: string | null) => void }

/** Hosts the dialogs behind `useConfirm()` / `usePrompt()`. One dialog at a time; extra calls queue. */
export function DialogsProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<Active | null>(null)
  const queue = useRef<Active[]>([])

  const next = useCallback(() => setActive(queue.current.shift() ?? null), [])
  const push = useCallback((item: Active) => {
    setActive((cur) => {
      if (cur) {
        queue.current.push(item)
        return cur
      }
      return item
    })
  }, [])

  const confirm = useCallback<ConfirmFn>(
    (options) => new Promise<boolean>((resolve) => push({ kind: 'confirm', options, resolve })),
    [push],
  )
  const prompt = useCallback<PromptFn>(
    (options) => new Promise<string | null>((resolve) => push({ kind: 'prompt', options, resolve })),
    [push],
  )
  const value = useMemo(() => ({ confirm, prompt }), [confirm, prompt])

  return (
    <DialogsContext.Provider value={value}>
      {children}
      {active?.kind === 'confirm' && (
        <ConfirmDialog
          open
          {...active.options}
          onConfirm={() => {
            active.resolve(true)
            next()
          }}
          onCancel={() => {
            active.resolve(false)
            next()
          }}
        />
      )}
      {active?.kind === 'prompt' && (
        <PromptDialog
          open
          {...active.options}
          onSubmit={(v) => {
            active.resolve(v)
            next()
          }}
          onCancel={() => {
            active.resolve(null)
            next()
          }}
        />
      )}
    </DialogsContext.Provider>
  )
}
