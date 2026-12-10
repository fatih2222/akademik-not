import { useCallback, useState } from 'react'

/** useState persisted as JSON in localStorage (default) or sessionStorage. Failures are ignored. */
export function usePersistentState<T>(
  key: string,
  initial: T,
  storage: 'local' | 'session' = 'local',
  validate?: (value: unknown) => value is T,
): [T, (value: T) => void] {
  const area = () => (storage === 'local' ? window.localStorage : window.sessionStorage)
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = area().getItem(key)
      if (raw == null) return initial
      const parsed: unknown = JSON.parse(raw)
      return validate ? (validate(parsed) ? parsed : initial) : (parsed as T)
    } catch {
      return initial
    }
  })
  const set = useCallback(
    (next: T) => {
      setValue(next)
      try {
        const s = storage === 'local' ? window.localStorage : window.sessionStorage
        s.setItem(key, JSON.stringify(next))
      } catch {
        /* storage unavailable: keep in memory only */
      }
    },
    [key, storage],
  )
  return [value, set]
}
