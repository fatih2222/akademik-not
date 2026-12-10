import { createContext, useContext } from 'react'

export interface ToastOptions {
  /** e.g. { label: 'Geri al', onClick: restore } */
  action?: { label: string; onClick: () => void }
  /** ms before auto-dismiss (default 4000; 7000 with an action; 0 = sticky). */
  duration?: number
}

export interface ToastApi {
  success: (message: string, options?: ToastOptions) => string
  error: (message: string, options?: ToastOptions) => string
  info: (message: string, options?: ToastOptions) => string
  dismiss: (id: string) => void
}

export const ToastContext = createContext<ToastApi | null>(null)

/** `toast.success('Kaydedildi')`, `toast.info('Not çöp kutusuna taşındı', { action: { label: 'Geri al', onClick } })`. */
export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx
}
