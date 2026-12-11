import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { isQuotaError, STORAGE_FULL_MESSAGE } from './storageFull'
import { useLocation, useNavigationType } from 'react-router-dom'
import { cleanupEmptyNotes, db, purgeOldTrash } from '../../data'
import { useToast } from '../ui'
import { recoverNoteDrafts } from '../notes/draftJournal'

const DAY_MS = 24 * 60 * 60 * 1000
let startupDone = false

/** Runs once per page load: trash purge, empty-note cleanup, database version warning. */
export function useStartupTasks() {
  const toast = useToast()
  useEffect(() => {
    if (startupDone) return
    startupDone = true
    // Any write that fails because the device is full (anywhere in the app): tell the user once.
    let warned = false
    window.addEventListener('unhandledrejection', (e) => {
      if (warned || !isQuotaError(e.reason)) return
      warned = true
      toast.error(STORAGE_FULL_MESSAGE, { duration: 0 })
    })
    void purgeOldTrash().catch((e) => console.warn('Çöp kutusu temizlenemedi:', e))
    // Replay edits cut off by an abrupt close first, so the cleanup never deletes a recovered note.
    void recoverNoteDrafts()
      .catch((e) => {
        console.warn('Kaydedilmemiş taslaklar kurtarılamadı:', e)
        return 0
      })
      .then((n) => {
        if (n > 0) toast.info(n === 1 ? 'Kaydedilmemiş bir not kurtarıldı.' : `${n} kaydedilmemiş not kurtarıldı.`)
        return cleanupEmptyNotes(DAY_MS)
      })
      .catch((e) => console.warn('Boş notlar temizlenemedi:', e))
    // Another tab/window upgraded the schema (new app version): Dexie closes this connection.
    // Tell the user instead of failing silently; the autosave keeps unsaved edits and retries.
    db.on('versionchange', () => {
      toast.info('Uygulama başka bir pencerede güncellendi. Sayfayı yenileyin.', {
        duration: 0,
        action: { label: 'Yenile', onClick: () => window.location.reload() },
      })
    })
  }, [toast])
}

/**
 * Ctrl/Cmd+K inside the note editor belongs to the editor ("bağlantı ekle"). The global search
 * shortcut is a `window` listener, so this `document` listener (runs earlier while bubbling)
 * stops the event from reaching it when the editor handled it or the focus is inside the editor.
 */
export function useEditorShortcutShield() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return
      const target = e.target instanceof Element ? e.target : null
      if (e.defaultPrevented || target?.closest('.ProseMirror')) e.stopPropagation()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}

/**
 * `<main>` is the scroll container, so React Router's window-based restoration does not apply:
 * new navigations start at the top, back/forward restores the previous position.
 */
export function useMainScroll(mainRef: RefObject<HTMLElement | null>) {
  const { key } = useLocation()
  const type = useNavigationType()
  const positions = useRef(new Map<string, number>())
  const current = useRef(key)

  useEffect(() => {
    const main = mainRef.current
    if (!main) return
    const onScroll = () => positions.current.set(current.current, main.scrollTop)
    main.addEventListener('scroll', onScroll, { passive: true })
    return () => main.removeEventListener('scroll', onScroll)
  }, [mainRef])

  useLayoutEffect(() => {
    const main = mainRef.current
    if (!main) return
    current.current = key
    const target = type === 'POP' ? (positions.current.get(key) ?? 0) : 0
    main.scrollTop = target
    if (!target) return
    // Lists render asynchronously: retry for a short while until the content is tall enough.
    let frames = 0
    let raf = 0
    const tick = () => {
      main.scrollTop = target
      if (Math.abs(main.scrollTop - target) > 2 && frames++ < 30) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [key, type, mainRef])
}
