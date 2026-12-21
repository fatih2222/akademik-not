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
type ReadingStatus = 'to-read' | 'reading' | 'finished' | 'abandoned'   // Okunacak, Okunuyor, Bitti, Yarım bırakıldı
interface Source { id; type; title; authors: string[]; year?; publisher?; isbn?; tags; collectionIds; pdfFileId?; createdAt; updatedAt
  // library (v2): status? currentPage? totalPages? startedAt? finishedAt? rating?(1-5) favorite? coverColor? hasCover?
  // bibliographic (v2): subtitle? translators?[] editors?[] edition? city? language? journal? volume? issue? pages? doi? url? accessedAt? originalYear?
  deletedAt?: number | null }                      // trash

type NoteKind = 'quote' | 'thought' | 'summary' | 'free'   // labels: Alıntı, Düşünce, Özet, Serbest
interface PdfAnchor { page; rects: {x;y;w;h}[] /* normalized 0..1 */; selectedText; color }
interface Note { id; sourceId: string | null; kind; title; content: unknown; plainText; pageStart?; pageEnd?; tags; collectionIds; pdfAnchor?;
  createdAt; updatedAt; linkedNoteIds?: string[] /* v3, derived from content */; pinned?; deletedAt?: number | null; trashedWithSourceId?: string; detachedFromSourceId?: string }
interface Collection { id; name; color; parentId: string | null; createdAt }
interface Concept { tag /* primary key */; description; updatedAt }   // v3: concept page of a tag
interface PdfFile { id; name; size; blob: Blob; pageCount?; createdAt }
interface PdfPageText { id /* `${fileId}:${page}` */; fileId; page; text }
interface CoverRecord { sourceId /* primary key */; blob: Blob; updatedAt }          // covers live outside `sources` to keep lists light
interface Deletion { id /* `${table}:${recordId}` */; table: 'notes'|'sources'|'collections'; recordId; deletedAt }   // tombstone
```
Also exports `NOTE_KIND_LABELS`, `SOURCE_TYPE_LABELS`, `READING_STATUS_LABELS`, `NOTE_KINDS`, `SOURCE_TYPES`, `READING_STATUSES`.

### Dexie schema (`src/data/db.ts`, DB name `akademik-not`, version 6)

| table | indexes |
| --- | --- |
| notes | `id, sourceId, kind, *tags, *collectionIds, createdAt, updatedAt, deletedAt, *linkedNoteIds` |
| sources | `id, type, title, *authors, *tags, *collectionIds, updatedAt, status, deletedAt` |
| collections | `id, name, parentId` |
| pdfFiles | `id, name` |
| pdfPageTexts | `id, fileId, page` |
| covers | `sourceId` |
| deletions | `id, table, deletedAt` |
| concepts | `tag, updatedAt` |
| readingSessions (v4) | `id, sourceId, startedAt` |
| pdfInk (v6) | `id, fileId, [fileId+page], updatedAt` |

**v6 `pdfInk`**: pen ink on PDF pages, one row per (file, page): `{ id: "fileId:page", fileId, page, strokes: InkStroke[], updatedAt }`, `InkStroke = { tool: 'pen'|'highlighter', color: InkColor name, width (fraction of page width), points: flat x,y }` in PAGE-NORMALISED coordinates (0..1), so ink stays put at any zoom/spread. Repo: `getPageInk`, `savePageInk` (empty list deletes the row), `deletePageInk`, `deleteFileInk`, `listFileInk`, hook `useFileInk(fileId)` (`src/data/pdfInk.ts`). Purging a PDF source deletes its ink.

Booleans (`favorite`, `pinned`) are not indexable: filter in JS. `deletedAt: null` rows are simply absent from the `deletedAt` index, so `where('deletedAt').above(0)` lists the trash.

**Migration v1 -> v2** (`.upgrade()`): sources get `status:'to-read', favorite:false, hasCover:false, coverColor (from title), deletedAt:null`; notes get `pinned:false, deletedAt:null`. `updatedAt` is NOT bumped (no cross-device churn). All v1 data is kept as is. **Migration v2 -> v3**: notes get `linkedNoteIds` (from `extractLinkedNoteIds(content)`, `updatedAt` not bumped); new `concepts` table.

### Note links & concepts

- Editor node `noteLink` (`attrs: { noteId, label }`, plain text `[[label]]`); typed via `[[` (picker in `features/editor/NoteLinkMenu.tsx`, includes "Yeni not oluştur"). Click navigates to `/notes/:id`; trashed/missing targets render struck through.
- `extractLinkedNoteIds(content)` (`data/noteLinks.ts`) is applied by `createNote`/`updateNote` (when `content` is patched) and by NotePage's save patch. `listBacklinks`/`useBacklinks(noteId)` = non-trashed notes whose `linkedNoteIds` contain the id. NotePage shows them via `Backlinks` (hidden when none).
- Concept pages: `getConcept`/`useConcept(tag)`, `setConceptDescription(tag, text)`; TagPage renders `ConceptDescription` (autosaved). Backups carry `concepts` (optional; merge: newer `updatedAt` wins); `linkedNoteIds` is re-derived on import when missing.

Schema changes require a new `db.version(n)` (only the data owner does that); always keep old versions declared.

### Trash, tombstones, empty notes

- **Soft delete**: `trashNote`, `trashSource(id, {withNotes})`, `restoreNote`, `restoreSource`. Trash/restore bump `updatedAt` so the state merges across devices. `withNotes: true` trashes the source's notes too (marked `trashedWithSourceId`, restored with the source); `false` detaches them (`sourceId = null`, `detachedFromSourceId` remembers the link; restoring the source relinks). Restoring a note whose source is still trashed restores it detached.
- **Hard delete** (`purgeNote`, `purgeSource`, `emptyTrash`, `purgeOldTrash(now)` = older than 30 days, plus legacy `deleteNote`/`deleteSource`/`deleteCollection`) always writes tombstones to `deletions`. Purging a source also removes its pdf blob, page texts, cover and notes trashed with it; other notes are detached.
- **Visibility**: every list/hook excludes trashed rows and tags counts too. `getNote`/`getSource`/`getSourceByPdfFileId` still return trashed rows (check `deletedAt`).
- **Empty notes**: `isNoteEmpty`, `discardNoteIfEmpty(id)` (hard delete + tombstone), `cleanupEmptyNotes(olderThanMs)`. App startup should call `purgeOldTrash()` and `cleanupEmptyNotes(...)`.
- **Transactions**: do not wrap Dexie calls in nested native `async` helpers inside a transaction (the zone is lost -> PrematureCommitError); helpers used inside transactions return Dexie promises.

### Repo (`src/data`: repo.ts, trash.ts, library.ts, hooks.ts)

IDs: `crypto.randomUUID()`; timestamps `Date.now()`. Update functions bump `updatedAt`.

- Notes: `createNote(input?)`, `updateNote`, `deleteNote` (permanent), `getNote`, `listNotes()` (newest first), `listRecentNotes(limit)`, `listNotesBySource`, `listNotesByTag`, `listNotesByCollection`, `listNotesForSourceOrdered(id, {pinnedFirst})`, `togglePinNote`
- Sources: `createSource` (defaults status/favorite/coverColor), `updateSource`, `deleteSource(id, deleteNotes)` (permanent), `getSource`, `listSources()`, `listSourcesFiltered({status, favorite, collectionId, tag, sort:'updated'|'title'|'author'|'added'|'year'})`, `listContinueReading`, `getLibraryStats`, `getSourceByPdfFileId`, `addPdf`, `getPdfFile`
- Reading: `setReadingStatus`, `updateReadingProgress`, `toggleFavorite`, `sourceStatus(s)` (missing = to-read), `sourceCoverColor(s)`
- Covers: `setCover`, `removeCover`, `getCover`
- Collections: `createCollection`, `updateCollection`, `deleteCollection` (tombstone), `getCollection`, `listCollections`
- Tags: `listAllTags()`
- Hooks (undefined while loading; single-record hooks -> `null` when missing): `useNotes, useNote, useNotesBySource, useNotesByTag, useNotesByCollection, useSources, useSource, useSourceByPdfFileId, useCollections, useCollection, useAllTags, usePdfHighlights, useSourcesFiltered, useContinueReading, useRecentNotes, useNotesForSourceOrdered, useLibraryStats, useTrash, useCoverUrl(sourceId)`
- `db` is exported for features that need direct table access.

## Backup (`src/features/backup`, format v2)

JSON file `{ app:'akademik-not', formatVersion: 2, exportedAt, dbVersion: 2, includesPdfs, counts, data: { sources, notes, collections, pdfFiles, pdfPageTexts, covers, deletions } }`. PDFs and covers carry `blobBase64` unless exported with the "files excluded" toggle. v1 files (no covers/deletions) are still imported (`formatVersion` 1..2 accepted; validation of the new optional fields is strict when present).

- **Restore** replaces everything (all 7 tables incl. tombstones) in one transaction; blob-less pdf/cover records keep the local blob of the same id.
- **Merge** (`planMerge`, pure): by id, newer `updatedAt` wins (so trashed state propagates); covers: newer `updatedAt` wins. Tombstones: an incoming record is not added if a (local or incoming) tombstone has `deletedAt >= updatedAt`; a local record is deleted if the file has such a tombstone (with its pdf file/page texts/cover; notes of a deleted source are detached; deleted collections are stripped from notes/sources). A local edit newer than the tombstone survives. Tombstones are unioned (max `deletedAt`). Records deleted before v2 have no tombstone and may come back from old backups.

## Google Drive backup (`src/features/drive`)

Browser-only: Google Identity Services token model + Drive REST v3 via `fetch`; scope `drive.file` (only files this app creates).
- `config.ts`: `GOOGLE_CLIENT_ID` (or `VITE_GOOGLE_CLIENT_ID`). Empty = the Ayarlar card says "Drive bağlantısı henüz yapılandırılmadı" and nothing else changes.
- `auth.ts`: lazy-loads `accounts.google.com/gsi/client`; the access token (~1 h) lives in memory only. A token is requested only from a tap (`requestToken`/`ensureToken`); `disconnect()` revokes it and clears local state.
- `state.ts`: localStorage `akademik-not:drive` (connected flag, last backup time, last data signature, folder ids; never tokens) plus an in-memory run status for the UI.
- `helpers.ts` (pure, tested): naming, retention (newest 10 kept, only files named `akademik-not-*.zip` are ever deleted), missing-binary detection, query/multipart builders. `driveApi.ts`: `DriveClient` (list, folders, multipart/resumable upload, delete, download; fetch injectable).
- Layout on Drive: visible folder "Akademik Not Yedekleri" (data ZIPs, created with `includePdfs:false`) and subfolder "dosyalar" (one file per PDF / cover, `appProperties {kind,id[,v]}`; covers are versioned by `updatedAt`). Binaries are uploaded first, then the data ZIP.
- `sync.ts`: `backupToDrive`, `listDriveBackups`, `downloadDriveBackup`, `attachMissingBinaries` (restore downloads only blobs missing locally, then the normal `mergeBackup` / `restoreBackupWithReport` run). `dataSignature` = counts + newest `updatedAt` of notes/sources, plus the pen-ink count and newest ink `updatedAt`.
- `controller.ts`: `runDriveBackup(interactive)`, single-flight; failures go to the diagnostics error log and a quiet status line. A success also calls `setLastExportAt`, so the home reminder stops nagging.
- `useDriveAutoBackup.ts`: mounted once as `<DriveAutoBackup />` in `AppProviders`. Backs up 2 min after the last change and on `visibilitychange` hidden, only while a valid token exists (never opens a popup). `useDriveBackupNudge` drives the "Drive'a yedekle" button in `QuickBackup` (connected, changed, last Drive backup > 24 h).
- UI: `DriveCard` at the top of Ayarlar → Yedekleme (connect, back up now, restore dialog with Birleştir / Tümünü değiştir, disconnect).

## PDF pen ink (`src/features/pdf`)

- "Kalem" button in the reader top bar toggles ink mode (not persisted); `InkToolbar` floats at the bottom of the reading area: Kalem / Fosforlu / Silgi, 4 colours (`INK_COLORS` of `editor/drawing.ts`, resolved to theme CSS variables at draw time), Geri al, close. Tool + colour persist in localStorage `akademik-not:pdf-ink`.
- `InkStore` (`inkStore.ts`, pure, tested): per-page immutable stroke lists, one global undo stack (an erase drag is one step), debounced save (300 ms) and `flush()` on `pagehide` / hidden / unmount. `ink.ts` = pure math (normalise, point thinning, eraser hit test); `inkRender.ts` = canvas drawing (quadratic smoothing, DPR-aware, pixel budget).
- `InkLayer` (per `PdfPageView`): a saved-strokes canvas + a live canvas, above the highlights. It captures input only in Kalem mode: pen and mouse draw, touch never does (scroll, pinch, page turns stay). `penGuard.ts` = palm rejection: touches are ignored by the reader gestures while a pen is down. A pen never swipes pages. In Kalem mode the text layer is `pointer-events: none` and pen selection (`penSelect.ts`) is off. The overlay exposes `data-ink-strokes` / `data-ink-active` (used by `e2e/hunt-ink.spec.ts`).
- Backup: `pdfInk` is an optional table in JSON (`data.pdfInk`) and ZIP (`data/pdfInk.json`) backups, counted in `counts.pdfInk`; older files restore with no ink. Merge: by id, newer `updatedAt` wins (`planMerge` → `pdfInkPut`); ink of PDFs removed by tombstones is dropped.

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

`/` home (temporary `HomePlaceholder` = NotesPage) · `/notes` all notes · `/trash` (placeholder) · `/settings` · `/dev/ui` (component gallery, not in sidebar) · `/sources` · `/sources/:id` · `/notes/:id` · `/collections` · `/collections/:id` · `/tags/:tag` (URL-encoded) · `/pdf/:fileId` (`?page=N`) · `/search`.

## Note autosave flow (`src/pages/NotePage.tsx`)

1. `NotePage` loads the note with `useNote(id)`, then renders `NoteForm key={note.id}` which copies fields into local state (the draft is the source of truth while editing; live-query updates are ignored after first load).
2. Any field change (title, kind, source, page range, tags, collections) or `NoteEditor.onChange(content, plainText)` calls `save(patch)`: patch is merged into a pending ref and a 500 ms debounce timer is (re)started; status shows "Kaydediliyor…".
3. On timer fire, `updateNote(id, pendingPatch)` writes to Dexie (bumps `updatedAt`) and status shows "Kaydedildi".
4. Pending changes are flushed on unmount/navigation. Deleting a note discards pending changes.

## Styling conventions & UI kit

Look & feel (1.0 "Mürekkep"): calm Apple-style structure (sidebar, materials, hairlines, springs) on warm paper (`#f4f3ef`), ink-indigo primary (`#3346d3`, dark `#8a98ff`), Literata serif for headings (`--font-heading`) and reading text, Inter for UI; small caps labels stay sans. Selected rows use the soft tint (`--color-primary-soft` + primary text); the only filled primary control in the sidebar is "Not ekle". Fonts are self-hosted (`src/styles/fonts.css`, latin + latin-ext).

Brand: `AppLogo` (`components/ui/AppLogo.tsx`) = indigo gradient tile, white "A", amber highlighter crossbar. `scripts/generate-icons.mjs` renders the same mark to `public/favicon.svg`, `icons/icon-192|512.png` (any), `icon-192|512-maskable.png`, `icon-512-monochrome.png` (Android themed icons), `favicon-32.png` and `apple-touch-icon.png`; keep both in sync. Theme colours (`theme-color` meta, manifest) live in `index.html`, `preferences.ts` and `vite.config.ts`.

### Rules
- **Never** use `window.confirm` / `window.prompt` / `alert` — use `useConfirm()` / `usePrompt()`. User feedback goes through `useToast()` (undo via `action`).
- Use tokens only (`var(--...)`); no hard-coded colors/spacing/radii. Component styles: CSS Modules next to the component.
- Import UI from `components/ui` (icons too: `SearchIcon`, `<Icon icon={...} />`); never import `lucide-react` directly in pages.
- Pages are wrapped in `<Page>` and start with `<PageHeader>`; empty lists use `<EmptyState>`; loading uses `<Skeleton>`/`<Spinner>`.
- Touch targets >= 40px (`--touch-target`); inputs use `--input-font-size` (>= 16px on touch to stop iOS zoom). Respect `prefers-reduced-motion` (global).
- Legacy global classes (`.btn .input .select .chip .card .page .page-header .field .row .muted .empty`) still work and are restyled, but new code should use the kit.

### Tokens (`src/styles/global.css`)
- colors: `--color-bg --color-surface --color-surface-alt --color-surface-sunken --color-border --color-border-strong --color-text --color-text-muted --color-text-subtle --color-primary(-hover|-soft) --color-on-primary --color-accent(-soft) --color-on-accent --color-danger(-soft) --color-success(-soft) --color-info(-soft) --color-highlight --color-focus --color-overlay --color-sidebar`
- type: `--font-sans --font-serif --font-size-xs|sm|md|lg|xl|2xl --line-height --line-height-tight`; all sizes are rem, so the UI scale preference scales everything
- space (4px scale): `--space-1..8` · radii `--radius-sm|md|lg|xl|full` · shadows `--shadow-sm|md|lg` · `--focus-ring` · motion `--duration-fast|--duration|--ease`
- layout: `--sidebar-width --sidebar-width-collapsed --topbar-height --content-max-width --content-wide-width --touch-target --input-font-size` · safe areas `--safe-top|right|bottom|left` · layers `--z-sidebar|backdrop|dialog|menu|toast|tooltip`

### Theme mechanism
`<html data-theme="light|sepia|dark" data-scale="small|normal|large">`. Preference ("Açık/Sepya/Koyu/Sistem", scale Küçük/Normal/Büyük) is stored in localStorage key `akademik-not:prefs` and applied by an inline script in `index.html` before first paint (no flash; also sets `<meta name="theme-color">`). `PreferencesProvider` (`components/preferences`) keeps it in sync, follows the OS when "system", and exposes `usePreferences()` → `{ theme, scale, resolvedTheme, setTheme, setScale }`. `<ThemeSwitcher/>` and `<ScaleSwitcher/>` are ready-made controls (use them on the Settings page). Providers (`Preferences > Toast > Dialogs`) are mounted in `src/app/AppProviders.tsx`.

### Shell
`components/Layout` + `Sidebar`: >= 1024px permanent sidebar that can collapse to an icon rail (persisted); below 1024px a drawer opened from the top bar (hamburger, page title, search). Sidebar sections: Kütüphane (Ana Sayfa, Kitaplık, Tüm Notlar, Raflar with counts), Etiketler (collapsible), Araçlar (Ara, Çöp Kutusu, Ayarlar), theme switcher in the footer. Main scroll container is `<main id="main">` (100dvh shell, safe-area aware).

### Components (`src/components/ui`, all exported from `index.ts`)
| Component | Usage |
|---|---|
| Button / ButtonLink | `<Button variant="primary" size="md" icon={<PlusIcon/>} loading>Kaydet</Button>` · `<ButtonLink to="/sources">Kitaplık</ButtonLink>` |
| IconButton | `<IconButton label="Sil" icon={<TrashIcon/>} variant="danger" />` (label required, shows tooltip) |
| Field + Input / Textarea / Select | `<Field label="Başlık" hint error required><Input value onChange/></Field>` (id/aria wired by context) |
| Checkbox / Switch | `<Checkbox label checked onChange/>` · `<Switch label checked onChange={(v)=>...}/>` |
| SegmentedControl | `<SegmentedControl aria-label="Görünüm" options={[{value,label}]} value onChange/>` |
| Tabs | `<Tabs aria-label tabs={[{id,label,count,content}]} value onChange/>` |
| Badge / Chip | `<Badge tone="accent" color?>Alıntı</Badge>` · `<Chip tag selected onClick onRemove to?>etiket</Chip>` |
| Card | `<Card to="/notes/1" padding="md">…</Card>` |
| PageHeader / Breadcrumbs | `<PageHeader title subtitle breadcrumbs={[{label,to}]} actions leading meta/>` |
| EmptyState | `<EmptyState icon={NotesIcon} title text action={<Button/>}/>` |
| Skeleton / SkeletonText / Spinner | `<Skeleton height={90}/>` · `<Spinner label/>` |
| Dialog | `<Dialog open onClose title footer>…</Dialog>` (portal, focus trap, Esc; `data-autofocus` marks initial focus) |
| ConfirmDialog / useConfirm | `if (await confirm({ title, message, tone: 'danger', confirmLabel })) …` |
| PromptDialog / usePrompt | `const name = await prompt({ title, label, defaultValue, validate })` → string | null |
| DropdownMenu | `<DropdownMenu label="İşlemler" items={[{label, icon, onSelect, to, danger}, {type:'separator'}]}/>` |
| Tooltip | `<Tooltip content="İpucu"><button/></Tooltip>` |
| Toast / useToast | `toast.success('Kaydedildi')` · `toast.info('Not çöp kutusuna taşındı', { action: { label: 'Geri al', onClick } })` |
| Kbd | `<Kbd>Ctrl K</Kbd>` |
| BookCover | `<BookCover title authors color? imageUrl? size="lg|number" kind?/>` (generated cover when no image; color derived from title when omitted) |
| ProgressBar / RatingStars | `<ProgressBar value={60} label showValue/>` · `<RatingStars value onChange/>` |
| Toolbar | `<Toolbar aria-label><ToolbarGroup/>…<ToolbarSeparator/><ToolbarSpacer/></Toolbar>` |
| Page / Section / SplitPane / Grid / Stack | `<Page width="wide">` · `<Section title actions>` · `<SplitPane start end endWidth/>` · `<Grid minItemWidth={150}>` shelves |
| Icon / icons | `<Icon icon={SearchIcon} size={18}/>`; set in `ui/icons.ts` |

Live gallery of every component/state: `/dev/ui` (`src/app/DevUiGallery.tsx`).

## Testing

Data-layer tests: `src/data/repo.test.ts` (Vitest + `fake-indexeddb/auto`, node environment). Feature agents may add tests inside their own folder (`src/features/<name>/**/*.test.ts`); use `// @vitest-environment jsdom` (add `jsdom` dev dep and report it) if DOM is needed.

## Markdown import
- `components/notes/markdownImport.ts`: pure `markdownToDoc(md)` → TipTap doc (headings, lists, task lists, quotes, code, rules, GFM tables, inline marks, links); round-trips with `noteToMarkdown`.
- `components/notes/markdownNote.ts`: `markdownNote(md, fileName)` (a leading H1 becomes the title, else the file name), `looksLikeMarkdown(text)` (≥ 2 distinct marker kinds), `MARKDOWN_MAX_BYTES` (2 MB).
- One file → `useNoteComposer().open({ initialMarkdown, fileName })`. Several files → `importMarkdownFiles(files)` creates free notes directly (the one deliberate exception to the composer-only rule). Hook `useMarkdownImport()` (`components/compose`) gives the hidden file input; used on Notlar ("İçe aktar") and Ayarlar → Yedekleme ("Markdown içe aktar").
- Paste: plain-text paste that looks like Markdown is pasted as is and a toast offers "Biçimlendir", which replaces the pasted range only if the document has not changed since (`NoteEditor` `handlePaste`). No silent conversion; never inside code blocks or when HTML is on the clipboard.

## Share target (Android "Paylaş")
- The manifest declares `share_target` (POST multipart to `./share-target`: title, text, url, PDF files).
- `public/share-target-sw.js` (loaded into the generated service worker via workbox `importScripts`)
  stores the payload in Cache `share-target` under a one-time id and answers 303 to `share?id=<id>`.
- `src/features/share/SharePage.tsx` (`/share`, also GET `?title=&text=&url=`) reads and deletes the
  payload: PDFs go through `usePdfUpload` (same flow as "Kitap ekle"); text/links open the composer
  via `useNoteComposer().open({ initialText })` (`initialText` prefills the composer body).

## Book highlights
`src/features/highlights/BookHighlights.tsx` on the book page lists the source's `pdfAnchor` notes by
page, with colour filters, search and "Markdown olarak kopyala".

## Print/PDF export

- src/features/export/html.ts renders the export model (ExportDocument, or one ExportNote via enderNoteHtml) to a standalone, escaped HTML page with an A4 print stylesheet (light theme, page numbers via @page). Tables are real <table>s; drawings are inline SVG built from editor/drawing.strokePath. Word and Markdown render tables as `a | b` rows and drawings as `[Çizim]`.
- print.ts (printHtml) prints through a hidden same-origin iframe (srcdoc), falling back to a new window; the user picks `PDF olarak kaydet` in the system print dialog. printNote.ts prints one note (scope `{ kind: 'note' }` in load.ts). Both are lazy-imported from ExportDialog and the NotePage menu.
- Note tree: `noteTree.ts` (pure, tested) builds ancestors + numbered subtree (order/labels from `data/pages`); `html.ts` renders it as the "Not ağacı" box under the title of a note PDF (omitted without parent/children). `PrintNoteDialog` (shown only for notes with sub-notes) offers "Alt notları da ekle": each sub-note then starts a new page with its tree number and a one-line "Üst not: A › B" breadcrumb (`renderNotesHtml`). Book/shelf export is unchanged.
- Notes cannot hold images today, so none are exported.
