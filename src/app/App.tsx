import { Route, Routes } from 'react-router-dom'
import { SearchPage } from '../features/search'
import { Layout } from '../components/Layout'
import { NotesPage } from '../pages/NotesPage'
import { SourcesPage } from '../pages/SourcesPage'
import { SourceDetailPage } from '../pages/SourceDetailPage'
import { NotePage } from '../pages/NotePage'
import { CollectionsPage } from '../pages/CollectionsPage'
import { CollectionDetailPage } from '../pages/CollectionDetailPage'
import { TagPage } from '../pages/TagPage'
import { PdfPage } from '../pages/PdfPage'
import { NotFoundPage } from '../pages/NotFoundPage'

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<NotesPage />} />
        <Route path="sources" element={<SourcesPage />} />
        <Route path="sources/:id" element={<SourceDetailPage />} />
        <Route path="notes/:id" element={<NotePage />} />
        <Route path="collections" element={<CollectionsPage />} />
        <Route path="collections/:id" element={<CollectionDetailPage />} />
        <Route path="tags/:tag" element={<TagPage />} />
        <Route path="pdf/:fileId" element={<PdfPage />} />
        <Route
          path="search"
          element={
            <div className="page">
              <SearchPage />
            </div>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
