import { Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { lazyWithRetry } from '../components/shell/lazyWithRetry'
import { HomePage } from '../pages/HomePage'
import { NotesPage } from '../pages/NotesPage'
import { SourcesPage } from '../pages/SourcesPage'
import { SourceDetailPage } from '../pages/SourceDetailPage'
import { CollectionsPage } from '../pages/CollectionsPage'
import { CollectionDetailPage } from '../pages/CollectionDetailPage'
import { TagPage } from '../pages/TagPage'
import { TrashPage } from '../pages/TrashPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { RouteFallback } from '../components/shell/RouteFallback'

// Heavy routes are code-split so the main bundle stays small (pdf.js, TipTap, search).
// lazyWithRetry survives a stale chunk after a deploy (retry, then one guarded reload).
const NotePage = lazyWithRetry(() => import('../pages/NotePage').then((m) => ({ default: m.NotePage })))
const PdfPage = lazyWithRetry(() => import('../pages/PdfPage').then((m) => ({ default: m.PdfPage })))
const SearchPage = lazyWithRetry(() =>
  import('../features/search').then((m) => ({ default: m.SearchPage })),
)

const SettingsPage = lazyWithRetry(() =>
  import('../features/backup').then((m) => ({ default: m.SettingsPage })),
)

const SharePage = lazyWithRetry(() => import('../features/share').then((m) => ({ default: m.SharePage })))

const DevUiGallery =lazyWithRetry(() => import('./DevUiGallery').then((m) => ({ default: m.DevUiGallery })))

const fallback = <RouteFallback />

export function App() {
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
        <Route path="tags/:tag" element={<TagPage />} />
        <Route
          path="pdf/:fileId"
          element={
            <Suspense fallback={fallback}>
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
