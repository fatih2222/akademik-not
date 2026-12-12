import type { ReactNode } from 'react'
import { SegmentedControl, Switch } from '../../components/ui'
import styles from './Reader.module.css'

export type ReadMode = 'page' | 'scroll'

interface ReaderViewMenuProps {
  mode: ReadMode
  onMode: (mode: ReadMode) => void
  spread: boolean
  /** Two pages fit side by side in the current reading area. */
  spreadAvailable: boolean
  onSpread: (on: boolean) => void
  night: boolean
  onNight: (on: boolean) => void
  highlightMode: boolean
  onHighlightMode: (on: boolean) => void
  /** Extra controls at the bottom (e.g. the reading session). */
  extra?: ReactNode
}

/** "Görünüm" popover: how the book is laid out and lit. Never a zoom control (fit is automatic). */
export function ReaderViewMenu({
  mode,
  onMode,
  spread,
  spreadAvailable,
  onSpread,
  night,
  onNight,
  highlightMode,
  onHighlightMode,
  extra,
}: ReaderViewMenuProps) {
  return (
    <div className={styles.viewMenu} role="group" aria-label="Görünüm" data-reader-menu="">
      <div className={styles.menuSection}>
        <span className={styles.menuCaption}>Okuma düzeni</span>
        <SegmentedControl<ReadMode>
          aria-label="Okuma düzeni"
          block
          value={mode}
          onChange={onMode}
          options={[
            { value: 'page', label: 'Sayfa' },
            { value: 'scroll', label: 'Kaydırma' },
          ]}
        />
      </div>
      <div className={styles.menuSection}>
        {mode === 'page' && (
          <Switch
            checked={spread && spreadAvailable}
            onChange={onSpread}
            disabled={!spreadAvailable}
            label="Çift sayfa"
            description={spreadAvailable ? 'Yan yana iki sayfa, kitap gibi' : 'Bu genişlikte tek sayfa gösterilir'}
          />
        )}
        <Switch checked={night} onChange={onNight} label="Gece modu" description="Koyu sayfa, göz yormaz" />
        <Switch
          checked={highlightMode}
          onChange={onHighlightMode}
          label="Vurgulama modu"
          description="Seçilen metin hemen vurgulanır"
        />
      </div>
      {extra && (
        <div className={styles.menuSection}>
          <span className={styles.menuCaption}>Okuma oturumu</span>
          <div className={styles.menuExtra}>{extra}</div>
        </div>
      )}
    </div>
  )
}
