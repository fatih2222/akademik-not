import { Suspense, lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { NotesPage } from '../pages/NotesPage'
import { SourcesPage } from '../pages/SourcesPage'
import { SourceDetailPage } from '../pages/SourceDetailPage'
import { CollectionsPage } from '../pages/CollectionsPage'
import { CollectionDetailPage } from '../pages/CollectionDetailPage'
import { TagPage } from '../pages/TagPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { Page, Spinner } from '../components/ui'
import { HomePlaceholder, TrashPlaceholder } from './placeholders'

// Heavy routes are code-split so the main bundle stays small (pdf.js, TipTap, search).
const NotePage = lazy(() => import('../pages/NotePage').then((m) => ({ default: m.NotePage })))
const PdfPage = lazy(() => import('../pages/PdfPage').then((m) => ({ default: m.PdfPage })))
const SearchPage = lazy(() =>
  import('../features/search').then((m) => ({ default: m.SearchPage })),
)

const SettingsPage = lazy(() =>
  import('../features/backup').then((m) => ({ default: m.SettingsPage })),
)

const DevUiGallery = lazy(() => import('./DevUiGallery').then((m) => ({ default: m.DevUiGallery })))

const fallback = (
  <Page>
    <Spinner label="Yükleniyor" />
  </Page>
)

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePlaceholder />} />
        <Route path="notes" element={<NotesPage />} />
        <Route path="trash" element={<TrashPlaceholder />} />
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
