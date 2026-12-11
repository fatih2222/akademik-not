import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

/** Ctrl/Cmd+K navigates to /search. Must be called inside a Router. */
export function useGlobalSearchShortcut(): void {
  const navigate = useNavigate()
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        navigate('/search', { state: { focus: true } })
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [navigate])
}
