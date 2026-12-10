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

// Heavy routes are code-split so the main bundle stays small (pdf.js, TipTap, search).
const NotePage = lazy(() => import('../pages/NotePage').then((m) => ({ default: m.NotePage })))
const PdfPage = lazy(() => import('../pages/PdfPage').then((m) => ({ default: m.PdfPage })))
const SearchPage = lazy(() =>
  import('../features/search').then((m) => ({ default: m.SearchPage })),
)

const SettingsPage = lazy(() =>
  import("../features/backup").then((m) => ({ default: m.SettingsPage })),
)

const fallback = <div className="page muted">Yükleniyor…</div>

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<NotesPage />} />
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
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
