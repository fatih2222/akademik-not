# Akademik Not — Architecture

Local-first academic note-taking PWA (Turkish UI). Users keep notes on physical books and on PDFs.
Three pillars: (1) organized notes, (2) built-in PDF reader, (3) Word-like rich editor.
Storage is IndexedDB only (Dexie). No accounts, no servers.

- UI text: **Turkish**. Code, identifiers, comments: **English**.
- Stack: Vite 8, React 19, TypeScript 7 (strict), react-router-dom 7, Dexie 4 + dexie-react-hooks, vite-plugin-pwa, Vitest + fake-indexeddb, oxlint (Vite template linter), plain CSS + CSS Modules.

## Commands

| Command | What |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | `tsc -b` + production build (+ PWA service worker) |
| `npm run typecheck` | `tsc -b` (no emit) |
| `npm run lint` | oxlint |
| `npm test` | `vitest run` (tests in `src/**/*.test.ts`, node env, `fake-indexeddb/auto`) |

All four (build, typecheck, lint, test) must pass before you hand back.

## Folder map

```
src/
  main.tsx                 entry (BrowserRouter + global.css)
  app/App.tsx              route table
  components/              shared shell/UI (Layout, Sidebar, NoteList, TagInput, SourceForm) + *.module.css
  pages/                   route pages (NotesPage, SourcesPage, SourceDetailPage, NotePage, Collections*, TagPage, PdfPage)
  lib/                     tiny helpers (format.ts, colors.ts)
  styles/global.css        design tokens, base styles, shared primitives (.btn .input .chip .card .page ...)
  data/                    Dexie schema, types, repo (CRUD), hooks (useLiveQuery)   <-- shared, do not edit from features
    types.ts db.ts repo.ts hooks.ts index.ts repo.test.ts
  features/
    editor/                owned by editor agent   (contract: NoteEditor)
    pdf/                   owned by pdf agent      (contract: PdfViewer, indexPdfText)
    search/                owned by search agent   (contract: SearchPage, useGlobalSearchShortcut)
docs/ARCHITECTURE.md       this file
```

Pages and shell import features ONLY via `src/features/<name>/index.ts`. Features import data via `src/data` (`import { ... } from '../../data'`).

## Ownership rules (parallel agents)

- Editor agent may only modify `src/features/editor/**`.
- PDF agent may only modify `src/features/pdf/**`.
- Search agent may only modify `src/features/search/**`.
- New npm dependencies are allowed, but report them (name + version + why).
- Do NOT change `src/data/**`, `src/pages/**`, `src/components/**`, `src/app/**`, `src/styles/**`, configs, or this file. If a contract change is needed, write it under **"Requested changes"** in your final report instead.
- `index.ts` of a feature must export ONLY the contract (nothing else leaks out).

## Data model (`src/data/types.ts`)

```ts
type SourceType = 'book' | 'pdf' | 'article' | 'other'
interface Source { id; type: SourceType; title; authors: string[]; year?; publisher?; isbn?;
  tags: string[]; collectionIds: string[]; pdfFileId?; createdAt: number; updatedAt: number }

type NoteKind = 'quote' | 'thought' | 'summary' | 'free'   // labels: Alıntı, Düşünce, Özet, Serbest
interface PdfAnchor { page: number /* 1-based */; rects: {x;y;w;h: number}[] /* x,y,w,h normalized 0..1 of page */; selectedText: string; color: string }
interface Note { id; sourceId: string | null; kind; title; content: unknown /* editor JSON, owned by editor */;
  plainText: string /* search */; pageStart?; pageEnd?; tags: string[]; collectionIds: string[];
  pdfAnchor?: PdfAnchor; createdAt; updatedAt }
interface Collection { id; name; color; parentId: string | null; createdAt }
interface PdfFile { id; name; size; blob: Blob; pageCount?; createdAt }
interface PdfPageText { id /* `${fileId}:${page}` */; fileId; page /* 1-based */; text }
```
(See the file for the exact `PdfRect` shape `{x,y,w,h}`; also exports `NOTE_KIND_LABELS`, `SOURCE_TYPE_LABELS`, `NOTE_KINDS`, `SOURCE_TYPES`.)

### Dexie schema (`src/data/db.ts`, DB name `akademik-not`, version 1)

| table | indexes |
| --- | --- |
| notes | `id, sourceId, kind, *tags, *collectionIds, createdAt, updatedAt` |
| sources | `id, type, title, *authors, *tags, *collectionIds, updatedAt` |
| collections | `id, name, parentId` |
| pdfFiles | `id, name` |
| pdfPageTexts | `id, fileId, page` |

Schema changes require a new `db.version(n)` (only the data owner does that).

### Repo (`src/data/repo.ts`) and hooks (`src/data/hooks.ts`)

IDs: `crypto.randomUUID()`; timestamps `Date.now()`. Update functions bump `updatedAt`.

- Notes: `createNote(input?)`, `updateNote(id, patch)`, `deleteNote(id)`, `getNote(id)`, `listNotes()` (newest first), `listNotesBySource(sourceId)` (by pageStart, no-page last), `listNotesByTag(tag)`, `listNotesByCollection(id)`
- Sources: `createSource(input)`, `updateSource`, `deleteSource(id, deleteNotes: boolean)` (false => notes get `sourceId = null`; pdf sources also delete their `PdfFile` + `PdfPageText`s), `getSource`, `listSources()`, `getSourceByPdfFileId(fileId)`, `addPdf(file: File)` -> `{ source, pdfFile }`, `getPdfFile(id)`
- Collections: `createCollection`, `updateCollection`, `deleteCollection(id)` (strips id from notes/sources, re-parents children), `getCollection`, `listCollections()`
- Tags: `listAllTags()` -> `{ tag, count }[]` across notes + sources
- Hooks (return `undefined` while loading; single-record hooks return `null` when not found): `useNotes, useNote, useNotesBySource, useNotesByTag, useNotesByCollection, useSources, useSource, useSourceByPdfFileId, useCollections, useCollection, useAllTags, usePdfHighlights(sourceId)`
- `db` is exported from `src/data` for features that need direct table access (e.g. the PDF feature writes `db.pdfPageTexts`, search reads `db.notes`/`db.pdfPageTexts`).

## Feature contracts (verbatim)

### 1. `src/features/editor/index.ts`
```ts
export function NoteEditor(props: {
  value: unknown                                   // editor JSON doc; may be null for new notes
  onChange: (value: unknown, plainText: string) => void
  placeholder?: string
}): JSX.Element
```
Notes: the page renders it once per note (`key` = note id) and treats `value` as the *initial* document (uncontrolled afterwards) — do not rely on `value` changing. Call `onChange` on every edit; the page debounces saving. `plainText` must be a faithful plain-text rendering (used by search). Placeholder stores `{ type: 'plain', text }`; the real editor must keep reading that legacy shape gracefully.

### 2. `src/features/pdf/index.ts`
```ts
export function PdfViewer(props: {
  fileId: string
  initialPage?: number
  highlights: Note[]                               // notes of this pdf that have pdfAnchor
  onCreateHighlight: (anchor: PdfAnchor) => void
  onHighlightClick?: (noteId: string) => void
}): JSX.Element

export async function indexPdfText(fileId: string): Promise<void>   // fills db.pdfPageTexts (+ optionally pdfFiles.pageCount)
```
`PdfPage` (src/pages) does NOT load the PDF blob: the viewer loads the blob itself via `getPdfFile(fileId)` / `db.pdfFiles`. On `onCreateHighlight` the page creates a `quote` note (`pdfAnchor`, `pageStart = page`, title/plainText from `selectedText`, `sourceId` of the pdf source). `/pdf/:fileId?page=N` => `initialPage`. `indexPdfText` is called fire-and-forget after `addPdf` (it should be idempotent: skip pages already indexed). The viewer fills the full height of its container (the page gives it a flex child with `overflow: auto`).

### 3. `src/features/search/index.ts`
```ts
export function SearchPage(): JSX.Element          // rendered at /search inside <div class="page">
export function useGlobalSearchShortcut(): void    // called once in Layout (inside Router); Ctrl/Cmd+K => navigate('/search')
```
Search should cover notes (title, plainText, tags), sources (title, authors) and `pdfPageTexts`. Link results to `/notes/:id`, `/sources/:id`, `/pdf/:fileId?page=N`.

## Routes (`src/app/App.tsx`)

`/` all notes · `/sources` · `/sources/:id` · `/notes/:id` · `/collections` · `/collections/:id` · `/tags/:tag` (URL-encoded) · `/pdf/:fileId` (`?page=N`) · `/search`.

## Note autosave flow (`src/pages/NotePage.tsx`)

1. `NotePage` loads the note with `useNote(id)`, then renders `NoteForm key={note.id}` which copies fields into local state (the draft is the source of truth while editing; live-query updates are ignored after first load).
2. Any field change (title, kind, source, page range, tags, collections) or `NoteEditor.onChange(content, plainText)` calls `save(patch)`: patch is merged into a pending ref and a 500 ms debounce timer is (re)started; status shows "Kaydediliyor…".
3. On timer fire, `updateNote(id, pendingPatch)` writes to Dexie (bumps `updatedAt`) and status shows "Kaydedildi".
4. Pending changes are flushed on unmount/navigation. Deleting a note discards pending changes.

## Styling conventions

- Tokens live in `src/styles/global.css` (`:root`, dark variants via `prefers-color-scheme`). Always use them; do not hard-code colors/spacing/radii:
  - colors: `--color-bg --color-surface --color-surface-alt --color-border --color-text --color-text-muted --color-primary --color-primary-hover --color-primary-soft --color-on-primary --color-danger --color-danger-soft --color-highlight`
  - type: `--font-sans --font-serif --font-size-sm|md|lg|xl --line-height`
  - space: `--space-1..6` (0.25rem .. 2rem) · radii: `--radius-sm|md|lg` · shadows: `--shadow-sm|md` · layout: `--sidebar-width --content-max-width --focus-ring`
- Shared primitive classes (global): `.btn .btn-primary .btn-danger .btn-sm .input .select .textarea .field .chip .chip-active .chip-tag .card .page .page-header .row .muted .empty`.
- Component styles: CSS Modules `Component.module.css` next to the component. Features should do the same inside their own folder.
- Responsive: sidebar collapses to a drawer under 900px; keep touch targets >= 40px.

## Testing

Data-layer tests: `src/data/repo.test.ts` (Vitest + `fake-indexeddb/auto`, node environment). Feature agents may add tests inside their own folder (`src/features/<name>/**/*.test.ts`); use `// @vitest-environment jsdom` (add `jsdom` dev dep and report it) if DOM is needed.
