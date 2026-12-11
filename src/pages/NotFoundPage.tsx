import { ButtonLink, EmptyState, HomeIcon, NotesIcon, Page, SearchIcon } from '../components/ui'
import { BookOpenIcon } from '../components/ui/icons'
import styles from './NotFoundPage.module.css'

export function NotFoundPage() {
  return (
    <Page width="narrow">
      <div className={styles.wrap}>
        <EmptyState
          icon={BookOpenIcon}
          title="Aradığınız sayfa bulunamadı"
          text="Bağlantı hatalı olabilir ya da bu sayfa taşınmış veya silinmiş olabilir."
          action={
            <div className={styles.actions}>
              <ButtonLink to="/" variant="primary" icon={<HomeIcon size={18} />}>
                Ana Sayfa
              </ButtonLink>
              <ButtonLink to="/notes" icon={<NotesIcon size={18} />}>
                Tüm Notlar
              </ButtonLink>
              <ButtonLink to="/search" icon={<SearchIcon size={18} />}>
                Ara
              </ButtonLink>
            </div>
          }
        />
      </div>
    </Page>
  )
}
