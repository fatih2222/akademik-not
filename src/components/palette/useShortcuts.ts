import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { trackLocation } from './lastOpened'

export function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof Element)) return false
  return !!t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], .ProseMirror')
}

/** Remembers the last opened pdf / book / note. */
export function useTrackLastOpened() {
  const { pathname, search } = useLocation()
  useEffect(() => trackLocation(pathname, search), [pathname, search])
}

/** Ctrl/Cmd+K toggles the palette. The editor shield stops the event before it gets here. */
export function usePaletteHotkey(toggle: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [toggle])
}

const GO: Record<string, string> = { h: '/', k: '/sources', n: '/notes', a: '/settings' }

/** "G" then H/K/N/A to jump between pages, "?" opens the shortcut list. Ignored while typing. */
export function useQuickSwitch(onHelp: () => void) {
  const navigate = useNavigate()
  const armed = useRef(0)
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      const k = e.key.toLowerCase()
      if (e.key === '?') {
        e.preventDefault()
        onHelp()
      } else if (armed.current > Date.now() && GO[k]) {
        e.preventDefault()
        armed.current = 0
        navigate(GO[k])
      } else if (k === 'g' && !e.shiftKey) {
        armed.current = Date.now() + 1200
      } else armed.current = 0
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [navigate, onHelp])
}
