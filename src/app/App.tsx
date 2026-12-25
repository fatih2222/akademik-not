import { Suspense, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { lazyWithRetry } from '../components/shell/lazyWithRetry'
import { HomePage } from '../pages/HomePage'
import { NotesPage } from '../pages/NotesPage'
import { SourcesPage } from '../pages/SourcesPage'
import { SourceDetailPage } from '../pages/SourceDetailPage'
import { CollectionsPage } from '../pages/CollectionsPage'
import { CollectionDetailPage } from '../pages/CollectionDetailPage'
import { TrashPage } from '../pages/TrashPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { RouteFallback } from '../components/shell/RouteFallback'

// Heavy routes are code-split so the main bundle stays small (pdf.js, TipTap, search).
// lazyWithRetry survives a stale chunk after a deploy (retry, then one guarded reload).
const loadNotePage = () => import('../pages/NotePage').then((m) => ({ default: m.NotePage }))
const loadPdfPage = () => import('../pages/PdfPage').then((m) => ({ default: m.PdfPage }))
const loadSearchPage = () => import('../features/search').then((m) => ({ default: m.SearchPage }))
const loadSettingsPage = () => import('../features/backup').then((m) => ({ default: m.SettingsPage }))

const NotePage = lazyWithRetry(loadNotePage)
const PdfPage = lazyWithRetry(loadPdfPage)
const SearchPage = lazyWithRetry(loadSearchPage)

const SettingsPage = lazyWithRetry(loadSettingsPage)

const SharePage = lazyWithRetry(() => import('../features/share').then((m) => ({ default: m.SharePage })))

const DevUiGallery =lazyWithRetry(() => import('./DevUiGallery').then((m) => ({ default: m.DevUiGallery })))

const fallback = <RouteFallback />

export function App() {
  useEffect(() => {
    const warm = () => {
      void loadNotePage().catch(() => {})
      void loadPdfPage().catch(() => {})
      void loadSearchPage().catch(() => {})
      void loadSettingsPage().catch(() => {})
    }
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm)
      return () => window.cancelIdleCallback(id)
    }
    const t = window.setTimeout(warm, 1500)
    return () => window.clearTimeout(t)
  }, [])

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="notes" element={<NotesPage />} />
        <Route path="trash" element={<TrashPage />} />
        <Route path="sources" element={<SourcesPage />} />
        <Route path="sources/:id" element={<SourceDetailPage />} />
        <Route
          path="notes/:id"
          element={
            <Suspense fallback={fallback}>
              <NotePage />
            </Suspense>
          }
        />
        <Route path="collections" element={<CollectionsPage />} />
        <Route path="collections/:id" element={<CollectionDetailPage />} />
        <Route path="tags/*" element={<Navigate to="/notes" replace />} />
        <Route
          path="pdf/:fileId"
          element={
            <Suspense fallback={<RouteFallback quiet />}>
              <PdfPage />
            </Suspense>
          }
        />
        <Route
          path="search"
          element={
            <div className="page">
              <Suspense fallback={fallback}>
                <SearchPage />
              </Suspense>
            </div>
          }
        />
        <Route
          path="settings"
          element={
            <Suspense fallback={fallback}>
              <SettingsPage />
            </Suspense>
          }
        />
        <Route
          path="share"
          element={
            <Suspense fallback={fallback}>
              <SharePage />
            </Suspense>
          }
        />
        <Route
          path="dev/ui"
          element={
            <Suspense fallback={fallback}>
              <DevUiGallery />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
