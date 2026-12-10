import { EmptyState, Page, TrashIcon } from '../components/ui'
import { NotesPage } from '../pages/NotesPage'

/** Temporary home: replaced by the real dashboard in the next wave. */
export function HomePlaceholder() {
  return <NotesPage />
}

/** Temporary trash page: replaced in the next wave. */
export function TrashPlaceholder() {
  return (
    <Page>
      <EmptyState icon={TrashIcon} title="Çöp kutusu yakında" text="Silinen notlar ve kaynaklar burada listelenecek." />
    </Page>
  )
}
