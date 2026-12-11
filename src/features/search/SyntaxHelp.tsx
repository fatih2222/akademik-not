import { useEffect, useId, useRef, useState } from 'react'
import { IconButton, InfoIcon } from '../../components/ui'
import styles from './SearchPage.module.css'

const ROWS: { syntax: string; meaning: string }[] = [
  { syntax: 'etiket:felsefe', meaning: 'Bu etikete sahip kayıtlar' },
  { syntax: 'tür:alıntı', meaning: 'Not türü (alıntı, düşünce, özet, serbest) veya kaynak türü (kitap, makale, pdf)' },
  { syntax: 'kaynak:"Saf Aklın"', meaning: 'Başlığında bu ifade geçen kaynağın kayıtları' },
  { syntax: 'yazar:kant', meaning: 'Yazarı bu ada sahip kaynakların kayıtları' },
  { syntax: 'sayfa:40-60', meaning: 'Yalnızca bu sayfa aralığındaki notlar ve PDF sayfaları' },
  { syntax: '-kelime', meaning: 'Bu kelimeyi içeren sonuçları çıkarır' },
  { syntax: '"tam ifade"', meaning: 'Kelimeleri bu sırayla içeren sonuçlar' },
]

/** Small "i" popover that explains the search operators. Closes with Esc or an outside click. */
export function SyntaxHelp() {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className={styles.helpWrap} ref={wrap}>
      <IconButton
        label="Arama ipuçları"
        icon={<InfoIcon size={18} />}
        pressed={open}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      />
      {open && (
        <div id={id} role="dialog" aria-label="Arama ipuçları" className={styles.popover}>
          <p className={styles.popoverTitle}>Arama işleçleri</p>
          <table className={styles.helpTable}>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.syntax}>
                  <th scope="row">
                    <code>{r.syntax}</code>
                  </th>
                  <td>{r.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.popoverNote}>
            İşleçler birlikte kullanılabilir: <code>kant etiket:ahlak -kuram sayfa:10-50</code>
          </p>
        </div>
      )}
    </div>
  )
}
