import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { descendantIds, moveNote, pageLabel, usePageTree, type PageNode } from '../../data'
import { Dialog, FileTextIcon, Input, cx, useToast } from '../ui'
import styles from './MovePageDialog.module.css'

interface Row {
  node: PageNode | null // null = top level
  depth: number
  path: string
}

function fold(s: string) {
  return s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i')
}

/** "Taşı…": pick the page a note goes under (or the top level). Its own sub-pages are not offered. */
export function MovePageDialog({ noteId, currentParentId, open, onClose }: { noteId: string; currentParentId: string | null; open: boolean; onClose: () => void }) {
  const tree = usePageTree()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const listRef = useRef<HTMLUListElement>(null)

  const rows = useMemo<Row[]>(() => {
    if (!tree) return []
    const blocked = descendantIds(tree, noteId)
    const out: Row[] = [{ node: null, depth: 0, path: 'En üst düzey' }]
    const walk = (list: PageNode[], depth: number, prefix: string) => {
      for (const n of list) {
        if (blocked.has(n.id)) continue
        const label = pageLabel(n)
        const path = prefix ? `${prefix} / ${label}` : label
        out.push({ node: n, depth, path })
        walk(tree.children.get(n.id) ?? [], depth + 1, path)
      }
    }
    walk(tree.roots, 0, '')
    return out
  }, [tree, noteId])

  const q = fold(query.trim())
  const shown = q ? rows.filter((r) => r.node && fold(r.path).includes(q)) : rows

  /** Enabled option buttons in list order. */
  const options = () => [...(listRef.current?.querySelectorAll<HTMLButtonElement>('button[role="option"]:not(:disabled)') ?? [])]

  function onSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      options()[0]?.focus()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // With a query the first match; without one nothing is picked blindly.
      const first = q ? shown.find((r) => r.node && r.node.id !== currentParentId) : undefined
      if (first?.node) void pick(first.node.id)
    }
  }

  function onListKey(e: KeyboardEvent<HTMLUListElement>) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const list = options()
    const i = list.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowUp' && i <= 0) {
      ;(e.currentTarget.parentElement?.querySelector('input') as HTMLInputElement | null)?.focus()
    } else list[Math.min(list.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
  }

  async function pick(parentId: string | null) {
    try {
      await moveNote(noteId, parentId)
      toast.success(parentId ? 'Sayfa taşındı.' : 'Sayfa en üst düzeye taşındı.')
      onClose()
    } catch {
      toast.error('Sayfa buraya taşınamaz.')
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Sayfayı taşı" size="md">
      <Input
        data-autofocus
        type="search"
        placeholder="Sayfa ara…"
        aria-label="Sayfa ara"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onSearchKey}
      />
      <ul ref={listRef} className={styles.list} role="listbox" aria-label="Hedef sayfa" onKeyDown={onListKey}>
        {shown.map((r) => {
          const id = r.node?.id ?? null
          const current = id === currentParentId
          return (
            <li key={id ?? 'root'}>
              <button
                type="button"
                role="option"
                aria-selected={current}
                disabled={current}
                className={cx(styles.option, current && styles.current)}
                style={q ? undefined : { paddingLeft: `calc(var(--space-3) + ${r.depth} * 16px)` }}
                onClick={() => void pick(id)}
              >
                <FileTextIcon size={15} aria-hidden="true" className={styles.icon} />
                <span className={styles.label}>{q ? r.path : r.node ? pageLabel(r.node) : r.path}</span>
                {current && <span className={styles.badge}>Şu an burada</span>}
              </button>
            </li>
          )
        })}
        {shown.length === 0 && <li className={styles.empty}>Eşleşen sayfa yok</li>}
      </ul>
    </Dialog>
  )
}
