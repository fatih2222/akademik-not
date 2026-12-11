import { Component, type ErrorInfo, type ReactNode } from 'react'
import { flushAllAutosaves } from '../notes/useAutosave'
import { isChunkLoadError } from './lazyWithRetry'
import styles from './shell.module.css'
import { logError } from '../diagnostics/errorLog'

interface Props {
  children: ReactNode
  /** Smaller, in-page variant (keeps the sidebar usable). */
  inline?: boolean
}
interface State {
  error: Error | null
}

/** Last line of defence: a friendly Turkish screen instead of a blank page. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uygulama hatası:', error, info.componentStack)
    logError(`${error.name}: ${error.message}`)
  }

  private reload = async () => {
    await flushAllAutosaves().catch(() => false)
    window.location.reload()
  }

  private home = () => {
    window.location.assign(import.meta.env.BASE_URL)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const stale = isChunkLoadError(error)
    return (
      <div className={this.props.inline ? styles.errorInline : styles.errorFull} role="alert">
        <div className={styles.errorCard}>
          <h1 className={styles.errorTitle}>{stale ? 'Uygulama güncellenmiş olabilir' : 'Bir şeyler ters gitti'}</h1>
          <p className={styles.errorText}>
            {stale
              ? 'Sayfanın bir bölümü yüklenemedi; yeni bir sürüm yayınlanmış olabilir. Sayfayı yeniden yüklemeniz yeterlidir.'
              : 'Beklenmeyen bir hata oluştu. Notlarınız bu cihazda güvendedir; sayfayı yeniden yükleyerek devam edebilirsiniz.'}
          </p>
          <div className={styles.errorActions}>
            <button type="button" className={styles.primaryBtn} onClick={this.reload}>
              Yeniden yükle
            </button>
            <button type="button" className={styles.ghostBtn} onClick={this.home}>
              Ana sayfaya dön
            </button>
          </div>
          <details className={styles.errorDetails}>
            <summary>Teknik ayrıntı</summary>
            <pre>{`${error.name}: ${error.message}`}</pre>
          </details>
        </div>
      </div>
    )
  }
}
