import { useCallback, useState, type ReactNode } from 'react'
import { db, restoreNote, togglePinNote, trashNote } from '../../data'
import { FileTextIcon, PinIcon, PinOffIcon, PlusIcon, TrashIcon, useToast, type MenuItem } from '../ui'
import { MovePageDialog } from './MovePageDialog'
import { TreeContextMenu } from './TreeContextMenu'

interface Options {
  /** Create a sub-note under the given note (the tree also unfolds it). */
  onAddSub: (id: string) => void
}

/**
 * Long-press menu of a tree row: open, add sub-note, move, pin, trash. `open` is called by the
 * tree drag hook when a long-press ends without movement.
 */
export function useRowMenu({ onAddSub }: Options): { open: (id: string, x: number, y: number) => void; element: ReactNode } {
  const toast = useToast()
  const [menu, setMenu] = useState<{ x: number; y: number; id: string; title: string; pinned: boolean } | null>(null)
  const [move, setMove] = useState<{ id: string; parentId: string | null } | null>(null)
  const [lastMove, setLastMove] = useState<{ id: string; parentId: string | null } | null>(null)
  const close = useCallback(() => setMenu(null), [])

  const open = useCallback((id: string, x: number, y: number) => {
    void db.notes.get(id).then((n) => {
      if (!n || n.deletedAt) return
      setMenu({ x, y, id, title: n.title.trim() || 'Başlıksız not', pinned: !!n.pinned })
      setLastMove({ id, parentId: n.parentId ?? null })
    })
  }, [])

  const items: MenuItem[] = menu
    ? [
        { label: 'Aç', icon: <FileTextIcon size={18} />, to: `/notes/${menu.id}` },
        { label: 'Alt not ekle', icon: <PlusIcon size={18} />, onSelect: () => onAddSub(menu.id) },
        { label: 'Taşı…', icon: <FileTextIcon size={18} />, onSelect: () => setMove(lastMove) },
        {
          label: menu.pinned ? 'Sabitlemeyi kaldır' : 'Sabitle',
          icon: menu.pinned ? <PinOffIcon size={18} /> : <PinIcon size={18} />,
          onSelect: () => void togglePinNote(menu.id).catch(() => toast.error('İşlem tamamlanamadı; yeniden deneyin.')),
        },
        { type: 'separator' },
        {
          label: 'Çöp kutusuna taşı',
          icon: <TrashIcon size={18} />,
          danger: true,
          onSelect: () => {
            const id = menu.id
            void trashNote(id)
              .then(() =>
                toast.info('Not çöp kutusuna taşındı.', {
                  action: {
                    label: 'Geri al',
                    onClick: () =>
                      void restoreNote(id).catch(() => toast.error('İşlem tamamlanamadı; yeniden deneyin.')),
                  },
                }),
              )
              .catch(() => toast.error('İşlem tamamlanamadı; yeniden deneyin.'))
          },
        },
      ]
    : []

  const element = (
    <>
      {menu && <TreeContextMenu x={menu.x} y={menu.y} label={menu.title} items={items} onClose={close} />}
      {move && <MovePageDialog noteId={move.id} currentParentId={move.parentId} open onClose={() => setMove(null)} />}
    </>
  )
  return { open, element }
}
