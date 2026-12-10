# Akademik Not - Audit (read-only)

Scope: `src/**`, `vite.config.ts`, `index.html`, `dist/` output (for SW checks). Snapshot taken while other agents were editing `src/data/*`, `global.css`, `index.html`; file:line refs are from the files as read and may have shifted. Everything below was verified by reading the code unless marked **(verify on device)**.

Owner areas: `data`, `backup`, `search`, `editor`, `pdf`, `pages-library`, `pages-notes`, `shell`, `pwa-config`.

Checked and found OK: router basename (`main.tsx:12` uses `BASE_URL` minus trailing slash; every internal link goes through `<Link>`/`navigate`, no string-built `href=`); GitHub Pages 404.html fallback; `start_url`/`scope` relative; pdf worker is bundled (`?url`) and precached (`.mjs` is in `globPatterns`, 1.27 MB < 5 MB limit); input font sizes are >= 16px (no iOS focus-zoom); Dexie transactions in `deleteSource`/`deleteCollection`/`restoreBackup`/`mergeBackup` contain only Dexie calls (no foreign awaits).

---

## Kritik

### K1. [data][pages-notes][editor] Autosave can lose the last edits; failures are silent
- `NotePage.tsx:59-81`. Saving is a 500 ms debounce + flush on React unmount only. There is no `visibilitychange` / `pagehide` / `beforeunload` handling anywhere (`grep` finds none in `src/`).
- Scenario (iPad PWA): type a sentence, swipe the app away / lock screen / switch app within 500 ms. JS is frozen, the timer never fires, iOS later kills the process: the last <=500 ms of typing, or a title/tag change, is gone. Same for closing a desktop tab (React cleanup does not run on tab close).
- `flush()` clears `pending.current` BEFORE `await updateNote(...)` (lines 62-66) and has no try/catch. If the write fails (QuotaExceededError, `DatabaseClosedError` after a Dexie `versionchange` caused by the v2 schema upgrade while an old tab is open, Safari "database connection lost"), the patch is dropped, the status stays "Kaydediliyor..." forever and an unhandled rejection is logged. The user keeps typing believing it is saved.
- Fix: (1) module-level registry of "dirty drafts" with `flushAll()`; call it on `document.visibilitychange` (hidden), `pagehide`, and editor `blur`; (2) keep the patch in `pending` until `updateNote` resolves (restore it on failure), show an error state ("Kaydedilemedi - tekrar dene") and retry with backoff; (3) call `db.on('versionchange')` handler that shows "Uygulama güncellendi, sayfayı yenileyin" instead of silently closing; (4) optionally mirror the draft to `localStorage`/a `drafts` table on every keystroke and recover on next load.

### K2. [pages-library][data] Source deletion is permanent, uses two chained `window.confirm`s with inverted semantics
- `SourceDetailPage.tsx:36-48`. First confirm: "silinsin mi?". Second confirm (only if notes exist): "Tamam: notlar da silinsin. Iptal: notlar kalsın". OK = destroy all notes; the default/Enter choice is the destructive one, and "Iptal" meaning "keep" is the opposite of normal dialog semantics. A tablet user tapping OK twice out of habit erases the notes. `deleteSource` (`repo.ts:104-119`) also deletes the PDF blob and all extracted page texts, so a 200 MB PDF is gone for good, with no undo. In Safari/Chrome, if the user ticked "prevent this page from creating dialogs", `confirm` returns false and the button silently does nothing.
- Same pattern: note delete (`NotePage.tsx:92`), collection delete (`CollectionDetailPage.tsx:33`).
- Fix: in-app modal with explicit buttons ("Kaynağı ve N notu sil" / "Yalnızca kaynağı sil, notları koru" / "Vazgeç"), type-to-confirm or, better, the v2 trash (soft-delete + "Geri al" toast). Make sure the trash covers the pdf blob + page texts, and that `mergeBackup` honours tombstones (see Y10).

### K3. [backup] Backups with PDFs do not scale: whole file is one JSON string
- Export: `backup.ts:64` base64-encodes each PDF into a JS string (+33%), kept in `parts[]`, then `new Blob(parts)` (`backup.ts:73`). Restore/merge: `SettingsPage.tsx:169` `await file.text()` (whole file as one string) -> `JSON.parse` (second copy) -> `base64ToBytes` per PDF (third copy). V8 strings cap near 512 MB-1 GB; iPad Safari kills the tab at far lower memory. A library of ~15 textbook PDFs (300-400 MB) will export (maybe) but be impossible to restore on the tablet - exactly the case the backup exists for.
- Fix: do not embed PDFs in JSON. Use a ZIP (e.g. `fflate`/`zip.js` streaming) with `data.json` + `pdfs/<id>.pdf` entries, or a multi-part format (JSON without blobs + separate PDF files, importer matches by id). Restore should stream PDF entries into IndexedDB one at a time. Also warn before export when `usage` is large.

---

## Yüksek

### Y1. [backup] Backup cache returns a stale file for 2 minutes
- `SettingsPage.tsx:102-104`: `build()` reuses `cache.current` if `includePdfs` is unchanged and < 2 min old. Cache is only cleared after restore/merge (line 194). Scenario: press "Yedekle", fix a typo in a note, press "Yedekle" again 30 s later -> the old file is downloaded, `markExported()` records "now", the reminder is silenced. User believes the latest edit is backed up.
- Fix: drop the cache, or key it on a DB change counter (`liveQuery` on max `updatedAt`/counts). `Paylaş` can keep a short cache only if invalidated by any write.

### Y2. [pwa-config][shell] No update UX, version skew can white-screen the app, no error boundary
- `vite.config.ts:30-37`: `registerType: 'autoUpdate'` + `skipWaiting` + `clientsClaim` + `cleanupOutdatedCaches`. `dist/registerSW.js` is the plain register (no reload code, no `virtual:pwa-register` import in `src/`). Result: the new SW takes control mid-session, deletes old precached chunks, the already-loaded page keeps its old `index-*.js`; the next lazy route (`NotePage-*.js`, `PdfPage-*.js`, search, settings - `App.tsx:13-21`) requests a hash that no longer exists in cache or on the server -> "Failed to fetch dynamically imported module" -> React throws from `lazy`.
- There is no `ErrorBoundary`/`errorElement` anywhere (`grep` empty) so any render/lazy error unmounts the whole tree: blank page. While in that state an edit made in the old code is unsaved (see K1).
- Fix: (1) add a root `ErrorBoundary` with "Yeniden yükle" and a data-safe message; (2) switch to `registerType: 'prompt'` and show a "Yeni sürüm hazır - Yenile" toast using `useRegisterSW`, calling `flushAll()` before `updateServiceWorker(true)`; (3) in `lazy` wrappers retry once then `location.reload()`; (4) bump the Dexie `versionchange` handler (see K1).

### Y3. [pages-notes] Tag page crashes on tags containing `%` (double decoding)
- `TagPage.tsx:7` does `decodeURIComponent(tag)` on a param that react-router 7 has already decoded. Tag `50%` -> router gives `50%` -> `decodeURIComponent('50%')` throws `URIError` during render -> blank app (no boundary). Tag `%41` silently becomes `A`. Sidebar (`Sidebar.tsx:45`) and SourceDetail (`:71`) link with `encodeURIComponent`, which is correct.
- Fix: use the param as is; wrap in try/catch if you want to be defensive; add the error boundary.

### Y4. [data][shell] `useAllTags` in the always-mounted Sidebar scans every note on every autosave
- `hooks.ts:42`, `repo.ts:229-239` (`db.notes.each(...)` loads every full note record, including the TipTap JSON `content`), mounted in `Sidebar.tsx:9`, also in `TagInput.tsx:15` and `SearchPage.tsx:125`. A liveQuery re-runs on ANY write to `notes`, so while typing in a note (a write every ~500 ms) the app re-reads all notes + sources. With 1000+ notes with long content this is tens of MB of structured-clone per second on a tablet.
- Fix: read only index keys: `db.notes.orderBy('tags').keys()` (multiEntry index, values not loaded) and count in JS, same for sources; or maintain a `tags` table. Throttle/debounce the observable. Better still, store note `content` in a separate table (`noteContents`) so list/aggregate queries never touch it (also fixes Y5).

### Y5. [pages-notes][data] Note lists load full documents; no virtualization
- `NotesPage.tsx:6` -> `useNotes()` -> `listNotes()` (`repo.ts:45`) returns every note with its full `content`; `NoteList.tsx:46-70` renders all as `<Link class=card>` (no windowing). 1000 notes = 1000 cards + the whole content graph in memory, re-fetched on every write to `notes` (e.g. highlighting in the PDF viewer, autosave in another tab). Same for `useNotesBySource/Tag/Collection`, `usePdfHighlights`.
- Also "Tüm Notlar" is ordered by `createdAt` (`repo.ts:46`), so a note you edited today stays buried; no sort option.
- Fix: split content out (see Y4), add a `NoteSummary` projection hook, virtualize with `@tanstack/react-virtual` (or paginate with "Daha fazla" like SearchPage), add sort (güncellenme / oluşturulma / başlık).

### Y6. [pdf] No pinch-to-zoom; touch/selection model is untested for iPad
- `PdfViewer.tsx` has only toolbar/select zoom and Ctrl +/- (`:342-358`). There is no touch-gesture handling and no `touch-action` rule (`PdfViewer.module.css`), so two-finger pinch zooms the WHOLE page (browser visual viewport): the sticky toolbar scales, the canvas is the old raster (blurry), and the layout the app computes (`containerWidth`, `fitScale`) is unaffected. On iPad this is the primary way people zoom a PDF.
- Fix: implement pointer-event pinch (two pointers) that applies a CSS transform during the gesture and commits `setZoom(scale*ratio)` on end, `touch-action: pan-x pan-y` on the pages container, and `wheel` + `ctrlKey` handling (trackpad pinch on desktop).
- Text selection on touch **(verify on device)**: the text layer lacks pdf.js' `.endOfContent` guard element (`PdfPageView.tsx:120-129`, CSS has no `.endOfContent`); on iOS/Chrome, dragging selection handles through empty areas of a page makes the selection jump to the end of the page/document. The floating "Vurgula" bar (`PdfViewer.tsx:499-522`, `position: fixed`, 250 ms debounced `selectionchange` at `:246-257`) can sit under the native iOS callout. Provide a larger, always-visible "Seçili metni vurgula" action in the toolbar as a fallback.

### Y7. [pdf][pages-library] Text indexing is fire-and-forget, parallel, never resumed
- `SourcesPage.tsx:28-32` starts `indexPdfText` for each selected file concurrently (each decodes the whole PDF in memory: N files -> N documents + N workers). It is the ONLY call site (grep). If the user navigates away is fine (module promise), but if the tab/PWA is closed or killed mid-index (a 400-page PDF takes a while, `yieldToUi` per page at `indexPdfText.ts:44`), `pdfPageTexts` stays partial and nothing ever finishes it: search silently misses part of the book. No progress/"indexing" indicator either. Scanned PDFs (no text layer) yield empty text with no notice.
- Fix: serialize indexing through a queue; on app start (and when opening a PDF) re-run `indexPdfText` for files whose `pageCount` != indexed count (it is already idempotent); store an `indexedAt/indexStatus` on `PdfFile`; show "Dizinleniyor 120/400" in SourceDetail; flag pages with no text ("taranmış PDF olabilir").

### Y8. [pages-library] PDF upload has no error handling
- `SourcesPage.tsx:23-38`: `try/finally` without `catch`. `addPdf` can reject (QuotaExceededError, Safari blob-in-IDB failures, non-PDF with .pdf extension). The rejection is unhandled, the spinner stops, the user sees nothing; for multi-file uploads the loop aborts at the first failure. `addPdf` (`repo.ts:135`) also never checks duplicates (same file twice = double storage + double index) and does not check `navigator.storage.estimate()` first.
- Fix: per-file try/catch with a result summary ("3 yüklendi, 1 başarısız: ..."), duplicate detection by `name+size` (or hash), quota pre-check, magic-byte `%PDF-` check.

### Y9. [search] Search index goes stale in several real cases and is heavy
- Hooks (`searchIndex.ts:181-210`) are per-connection and only installed after the first visit to /search. (a) Changes made by another tab/window are not seen; `reconcile()` (`:159-171`) compares only table COUNTS, so edits (same count) from another tab, or a restore of a different backup with the same counts, stay stale until reload. (b) `restoreBackup` uses `table.clear()` then `bulkAdd`; Dexie does not fire `deleting` hooks for `clear()` **(verify)** so removed records remain searchable if counts coincidentally match. (c) `reconcile` runs only when the SearchPage mounts.
- Memory/time: the index is in-memory only and rebuilt from IndexedDB on every app session; `recs` keeps every PDF page text a second time next to MiniSearch's own structures (`:279`, `:300`), so a library of 20 books x 300 pages x ~3 KB is ~18 MB of raw text twice plus the inverted index. First search after launch waits for the whole build on a tablet.
- Fix: version the index with `max(updatedAt)`+counts per table, use Dexie `liveQuery`/`storagemutated` (cross-tab) or `BroadcastChannel` to mark dirty, call `rebuild()` after restore/merge explicitly, don't retain `page.text` in `recs` (read snippet text from IDB on demand), consider persisting MiniSearch JSON in IDB.

### Y10. [backup][data] Restore/merge correctness gaps
- Restore wipes everything with no safety net (`backup.ts:97-103`): no automatic pre-restore snapshot to download; a wrong file (older backup) = permanent loss of newer work. Add "Önce mevcut verinin yedeğini indir" step or keep the previous DB until success.
- Restore and merge do not check referential integrity: notes with `sourceId` of a missing source (merge fixes only incoming notes, `mergePlan.ts:86-92`; restore not at all), sources whose `pdfFileId` has no pdfFile because the blob was absent (`backup.ts:90-95`, `mergePlan.ts:98-104`), `pdfPageTexts` whose file was skipped, collectionIds pointing to missing collections. Result: "PDF'i aç" -> "PDF bulunamadı", orphans in storage, dangling filters.
- Merge is add-only for collections and pdf files (`planAddOnly`): a renamed/recolored collection never propagates; deletions are not propagated and resurrect (page 313-315 of SettingsPage admits it). The data agent's tombstones/trash must be taught to `planMerge` AND to `validateBackup` (bump `BACKUP_FORMAT_VERSION`/`DB_VERSION=1` at `backup.ts:14`, `format.ts:5`; importer must still accept v1 files).
- Last-writer-wins by `updatedAt` between a tablet and a PC with different clocks, equal timestamps keep local silently (`mergePlan.ts:54-57`); whole-record replacement loses non-conflicting field edits from the other device (tags on one, text on the other). At least show a conflict count and keep the loser as a duplicate note ("(çakışma kopyası)") instead of discarding.

### Y11. [shell][pages-notes] Route change keeps the scroll position of `<main>`
- `Layout.tsx:35-37` + `Layout.module.css:14`: `main` is the scroll container and is the same DOM node across routes. React Router's scroll restoration targets `window`, so opening a note from the middle of a long list lands the note page scrolled down by the same offset (toolbar and title off-screen); `Geri` does not restore the list position either.
- Fix: `useLayoutEffect(() => mainRef.current.scrollTo(0,0), [pathname])` (and per-location scrollTop memory for list pages), or key `<main>` by location, or make `window` the scroller.

---

## Orta

### O1. [pdf] Zoom / re-render quality
- `PdfPageView.tsx:117-130`: the new canvas/text layer replace the old ones only after the render finishes; during that time the page box already has the new size (`:163`) but the old canvas keeps its old fixed CSS size and the old text layer is mis-scaled: blank/offset page, and selecting text then gives wrong rects. Fast zoom (+ +) cancels correctly (cleanup `:138-142`) but never displays an intermediate. Fix: keep old canvas with CSS `transform: scale(newScale/oldScale)` until the new one is ready (what pdf.js does), hide the text layer meanwhile.
- Old canvases are replaced without `width=0` (`:118`), only the "leave neighbourhood" path zeroes them (`:150-153`). iOS Safari retains canvas backing memory until GC; fast zooming through a 300-page book can hit the canvas memory cap and blank all pages. Zero the replaced canvas.
- `rootMargin: '150% 0px'` (`:80`) at 25-50% zoom keeps dozens of pages (each up to 16 MP, `MAX_CANVAS_PIXELS` `:8` x several) alive. Limit by pixel budget, not by distance.
- Whole file read into memory: `new Uint8Array(await file.blob.arrayBuffer())` (`PdfViewer.tsx:95`, also `indexPdfText.ts:18`). For 100+ MB PDFs prefer `getDocument({ url: URL.createObjectURL(blob) })` (range requests, lower peak memory).
- Page size scan touches every page at open (`PdfViewer.tsx:117-142`); until done all pages use page-1 size (`:381-382`), so scrollbar length/anchor jump. Acceptable, but mixed-size PDFs (scans with covers) will visibly shift.

### O2. [pdf] pdf.js resources not configured (offline correctness)
- `pdfjs.ts` only sets `workerSrc`. `getDocument` (`PdfViewer.tsx:96`, `indexPdfText.ts:18`) passes no `cMapUrl`, `standardFontDataUrl`, `wasmUrl`. Old academic PDFs with non-embedded standard fonts, CJK/CID fonts, or JPEG2000 images render with wrong glyphs/blank images/console warnings, and those assets are not precached either. Copy `cmaps/`, `standard_fonts/`, `wasm/` from `pdfjs-dist` into `public/` (or import `?url`), pass the URLs, and include them in precache.

### O3. [pdf][pages-notes] Highlight workflow gaps
- Multi-page selection silently keeps only the first page (`PdfViewer.tsx:215-220`), text and rects truncated with no notice.
- Clicking a highlight navigates to the note (`PdfPage.tsx:51`); `Geri` there goes to `/sources/:id` (`NotePage.tsx:102`), not back to the PDF page: reading flow is broken. Use `navigate(-1)` or a "PDF'e dön (s. N)" link (the existing link at `NotePage.tsx:222-230` is only shown with sourceId and uses `sources?.find(...)?.pdfFileId ?? ''`, which yields `/pdf/?page=N` -> NotFound while `sources` is still loading; use `useSource(sourceId)` and hide until loaded).
- No way to change colour, delete or list highlights inside the viewer; duplicates can be created by highlighting the same text twice; no confirmation/feedback after creating (only the rect appears).
- `highlights` are `pointer-events:none` with `role="button"` and no tabindex (`PdfPageView.tsx:172-184`): announced to screen readers as buttons that cannot be activated.
- Manual page numbers on notes of a PDF source do not link to the PDF (only anchored notes do).

### O4. [editor] Per-keystroke serialization and shortcut conflicts
- `NoteEditor.tsx:202-204`: `e.getJSON()` + `e.getText()` on every transaction. For a long note (tens of pages) this is O(doc) per keystroke and then `NoteForm` re-renders (`setStatus('saving')` on each keystroke, `NotePage.tsx:73`). Compute lazily at flush time: pass `getSnapshot()` through `onChange`, or debounce inside the editor.
- Ctrl/Cmd+K is captured globally (`useGlobalSearchShortcut.ts:9-12`) even when focus is in the editor, navigating away mid-sentence. In a Word-like editor Ctrl+K means "insert link". Ignore the shortcut when `e.target.closest('.ProseMirror')` (use the toolbar/`Ctrl+Shift+K`/`/` for search) or let the editor own it. (Pending save is flushed on unmount so no data loss, just surprise.)
- Link insertion uses `window.prompt` (`NoteEditor.tsx:87`) and no URL normalisation: `example.com` becomes a relative link **(verify TipTap Link version behaviour)**. Replace with an inline popover; prepend `https://`.
- Toolbar buttons use `onMouseDown preventDefault` to keep selection (`:44`); on iPad (touch, pointer events) **(verify on device)** the keyboard may still dismiss; consider `onPointerDown`.
- Editor/Apple Pencil: no ink/handwriting input exists although the project goal mentions pen input (see Missing features).

### O5. [pages-notes][data] Tags: duplicates by case / Turkish casing; exact-match everywhere
- `TagInput.tsx:20` (`value.includes(tag)`), `repo.ts:229-239`, `listNotesByTag` (`repo.ts:60`) and the search filter (`searchIndex.ts:362-365`) all compare tags case-sensitively: `Felsefe`, `felsefe`, `FELSEFE`, `Işık`/`ışık`/`IŞIK`/`Isik` are different tags and show up as separate entries in the sidebar and datalist, notes split across them.
- Fix: canonical key = `toLocaleLowerCase('tr')` (reuse `foldTurkish` from search for accent-insensitivity if desired) used for dedupe and lookup; on commit adopt the already-existing spelling from `useAllTags`; provide "etiketleri birleştir / yeniden adlandır" in settings (rename = rewrite all notes+sources). Normalize `#` and internal whitespace too.

### O6. [pages-notes] Page numbers validated weakly
- `parsePositiveInt` (`format.ts:20-23`) uses `parseInt`: `"12abc"` -> 12, `"3.9"` -> 3, `"0"`/`"-4"` silently cleared; no check that `pageEnd >= pageStart` (`NotePage.tsx:166-181`), no support for roman numerals / "ix", "s. 12-14" ranges or non-integer folios, no upper bound vs `PdfFile.pageCount`. Use `^\d+$` validation with inline error and swap/auto-fix end < start; allow free-text `pageLabel` as a secondary field for roman pages.

### O7. [pages-library][data] Delete/dangling reference details
- `deleteSource` with `deleteNotes=false` detaches notes but keeps their `pdfAnchor`/`pageStart`, while the PDF is deleted: the note keeps a highlight anchor to a file that no longer exists (and `NotePage.tsx:222` hides the link). Either strip `pdfAnchor` on detach or warn.
- `Source.collectionIds` exists, is searched/filtered, merged and deleted-from (`deleteCollection`), but there is no UI to put a source into a collection (`SourceForm.tsx`) - dead data path. Collections `parentId` also has no UI.
- `getSourceByPdfFileId` (`repo.ts:130`) is a full table scan with `filter`; add `pdfFileId` to the `sources` index in the v2 schema (used on every PdfPage load and every search hit render).
- `updateNote` on a note deleted elsewhere (other tab) resolves with 0 rows updated and the editor shows "Kaydedildi" (`repo.ts:33`, `NotePage.tsx:66-67`). Check the return value and show "Bu not silinmiş".

### O8. [pages-notes] Two tabs / two windows editing the same note
- `NotePage.tsx:46-54`: the live query result is ignored after first load by design; two tabs on the same note overwrite each other's `content`/`plainText` (last write wins, whole document), no warning. On iPad with split view or a PWA + Safari tab this is easy to hit. Fix: `BroadcastChannel('note:<id>')` or compare `updatedAt` before write (optimistic concurrency: write only if DB `updatedAt` == the one loaded/last written, otherwise show "Bu not başka yerde değişti" with merge/duplicate options).

### O9. [pwa-config] Storage persistence and iOS specifics
- `main.tsx:8` calls `navigator.storage.persist()` without a user gesture; on Safari it is a no-op/denied. A plain Safari tab (not added to Home Screen) has IndexedDB evicted after ~7 days without use (ITP). Detect `!matchMedia('(display-mode: standalone)')` on iOS and show an "Ana ekrana ekle" banner; show persisted status on the main screen, not only Settings; make the "backup is stale" reminder (`SettingsPage.tsx:100`, shown only on the settings page) visible globally (e.g. Sidebar badge).
- `apple-mobile-web-app-status-bar-style` missing; `theme_color`/`background_color` in the manifest are light only (`vite.config.ts:48-49`) while `index.html` has dark media metas.
- `a.download` of a blob URL in an iOS standalone PWA **(verify on device)** often opens a preview instead of saving; `Paylaş` (share sheet) is the safer path - make it the default on touch devices.
- Safe areas: `index.html:7` sets `viewport-fit=cover` but no CSS applies `env(safe-area-inset-*)` yet (`--safe-*` variables are being introduced in `global.css:94-97` and are not used by any module CSS at the time of reading): notch/home-indicator overlap in landscape standalone. Apply to `.shell`, `.topbar`, drawer, PDF toolbar, floating bar.

### O10. [pwa-config] Offline coverage
- Precache holds js/css/html/svg/png (`vite.config.ts:33`). Fonts (new `fonts.css` imports woff2 from `node_modules`) are matched by `woff2` only if emitted to `dist/assets` - check after the UI agent's change; the PDF.js assets in O2 are not covered. No runtime "offline ready" feedback, and no navigation preload. `navigateFallback: 'index.html'` has no denylist (fine for this app).

### O11. [shell] Accessibility / mobile shell
- Drawer (`Layout.module.css:35-46`): only `transform` hides it, so its links/buttons stay in the tab order and screen-reader tree when closed; no Escape to close, no focus trap/restore, backdrop is a click-only div. Use `inert`/`visibility:hidden` when closed and `role="dialog"` + focus management when open.
- `:focus-visible { box-shadow }` (`global.css`) is overridden on elements with their own `box-shadow` (e.g. `.card` links in NoteList/SourcesPage get `box-shadow: var(--shadow-sm)` -> ring may be replaced depending on specificity) - verify keyboard focus is visible on card links.
- Route changes do not move focus or update `document.title` (always "Akademik Not"); no skip-link; `Ctrl K` hint shown on iPad/Mac (`Sidebar.tsx:33`) - show `⌘K` on Apple platforms.
- Touch targets under 44 px: `.btn-sm` 32 px (`global.css:180-184`), editor toolbar buttons 36 px (`NoteEditor.module.css:23-24`), PDF toolbar 36 px (`PdfViewer.module.css:30-31,100-105`), tag remove `×` button, Sidebar count `0.7rem` text (`Sidebar.module.css:60`). Apple HIG minimum is 44 px; use `@media (pointer: coarse)` to enlarge.
- Search combobox ARIA: listbox contains sections/lists/links rather than `role=option` children; `aria-activedescendant` points at link ids (`SearchPage.tsx:265-275, 394`). Screen readers will not announce options correctly.

### O12. [pages-library][pages-notes] Missing feedback and states
- No toast/confirmation after: creating a highlight, deleting a note/source/collection, saving a source, creating a note/collection. `Kaydedildi` never clears.
- `SourcesPage`, `CollectionsPage`, `TagPage`, `NoteList` have no search/sort within the list; filters (`SourcesPage.tsx:18`, `NoteList.tsx:16`) reset on navigation. Empty states are plain dashed boxes without a call-to-action button (e.g. "Henüz not yok" in a filtered list has no "Filtreyi temizle").
- `NotePage.tsx:27` loading state is text only; lazy-route fallback `Yükleniyor...` (`App.tsx:23`) has no skeleton, `NotFoundPage` fine.
- `CollectionDetailPage.tsx:51-62` renames only on blur (Enter does nothing, Escape does not revert).
- `CollectionsPage`: duplicate names allowed; no edit of parent; no counts per collection.

---

## Düşük

### D1. `window.confirm` / `window.prompt` / `alert` occurrences (complete list)
| File:line | Use |
| --- | --- |
| `src/pages/NotePage.tsx:92` | `confirm('Bu not silinsin mi?')` |
| `src/pages/SourceDetailPage.tsx:39` | `confirm('<title> kaynağı silinsin mi?')` |
| `src/pages/SourceDetailPage.tsx:42` | `confirm('...Tamam: notlar da silinsin. İptal: notlar kalsın')` (inverted semantics, see K2) |
| `src/pages/CollectionDetailPage.tsx:33` | `confirm('<name> koleksiyonu silinsin mi? Notlar silinmez.')` |
| `src/features/editor/NoteEditor.tsx:87` | `prompt('Bağlantı adresi ...')` |
No `alert()` calls. Replace with one shared `<ConfirmDialog>` / `useConfirm()` (the Settings page already has a hand-rolled modal, `SettingsPage.tsx:354-396`, without focus trap or Escape handling - extract and reuse). **[shell]/[pages-*]/[editor]**

### D2. [pages-*][shell] Turkish copy inconsistencies
- Register: SearchPage uses informal imperative (`SearchPage.tsx:277,384-388`: "ara", "kontrol et", "dene", "kullan", "gez", "Enter ile aç") while the rest of the app uses formal plural ("yazın", "ekleyin", "alın", "isterseniz"). Pick one (formal "-ın" is used in 90% of copy).
- `PDF'i aç` (`SourceDetailPage.tsx:80`) vs `PDF'te göster` (`NotePage.tsx:227`); bare `Sil` buttons (no object) vs `Notu sil`; `Kaynağı kaydet`/`Kaydet`; `Yedekle`/`Paylaş` (what is shared?). "Hızlı not" button text prefixed with a full-width plus `＋` (`Sidebar.tsx:21`).
- `APP_VERSION = '1.0.0'` hard-coded (`SettingsPage.tsx:23`) while `package.json` says `0.0.0`; inject from `import.meta.env`/`define`.
- Dates use `tr-TR` only in Settings; note lists show no dates at all.

### D3. [data] Minor data-layer items
- `createNote({...input})` spreads input AFTER defaults but `id/createdAt` after input - fine; but `createSource` callers can pass `pdfFileId` arbitrary (no validation).
- `listCollections` sorts by name only; `listNotesBySource` sorts pages numerically but notes without page come last in creation order only.
- `deleteCollection` strips ids with `.modify` (OK) but does not bump `updatedAt` on notes/sources, so a subsequent `mergeBackup` from the other device (older `updatedAt`, still containing the collection id) is `kept`-local OK, while the reverse direction re-adds the id; deletion of a collection is not representable in merges (tombstone needed).
- `updateCollection` does not bump anything (no `updatedAt` field on Collection) -> cannot be merged by recency.
- `indexPdfText` writes `pageCount` via `db.pdfFiles.update` (`:22`) - not a note change, fine; but it fires `pdfFiles` liveQueries nowhere used.

### D4. [pdf] Small PDF viewer items
- `lastAnchor`/page tracking uses a hard-coded `48 + 40` px line (`PdfViewer.tsx:184,285`): wrong when the toolbar wraps to two lines on narrow tablets (`flex-wrap`, `PdfViewer.module.css:13`).
- `setZoomMode('fit')` is not persisted per file; last read page is not remembered (reopening starts at page 1 unless `?page=`).
- Selection text normalisation collapses whitespace (`:221`) so line-break hyphenation ("ya-\nzar") is stored as "ya- zar".
- `COLORS` highlight palette is hard-coded hex (OK) but `.hl` uses `mix-blend-mode: multiply` on a white page - fine in dark mode, but the stored colour is not adapted for note chips.

### D5. [pwa-config] Build/config nits
- `vite.config.ts:25`: `base` for dev is `/` but `isPreview` uses `/akademik-not/` - fine; manifest has no `id` (set `id: '/akademik-not/'` so a future path change does not create a second install) and no screenshots/shortcuts ("Hızlı not" shortcut would be useful).
- Chunk sizes (dist): main 453 KB, NotePage chunk 465 KB (TipTap), pdfjs 444 KB + worker 1.27 MB - acceptable; the NotePage chunk is the first lazy hop for every note, consider preloading it on idle from the notes list.
- Search/Settings chunk names not visible in dist listing (likely inlined/merged) - confirm lazy split is effective after UI changes.

---

## Missing features (brief; for a user keeping notes on physical books + PDFs)

1. Undo / Trash (in progress by data agent) and per-note version history.
2. Citation helpers: page-aware quote -> formatted reference (APA/Chicago/ISO 690), BibTeX/RIS import-export (in progress), ISBN/DOI lookup, duplicate-source detection.
3. Notes on physical books: attach a photo of the page (camera/image paste in editor; images are currently unsupported in TipTap setup), optional OCR of that photo; reading status per source (okunacak/okunuyor/bitti), progress (page x of total), cover image.
4. PDF: highlights/annotations side panel (list, edit colour, delete, jump), bookmarks, outline/TOC, in-document find (Ctrl+F), last-read page memory, area/figure highlight, underline/strike, ink/Apple Pencil drawing (stated project goal "pen"), OCR for scanned PDFs, page thumbnails.
5. Note linking: `[[wiki]]` links / backlinks between notes and sources; "all notes about page 45 of this book".
6. Organisation: sort/pin/favorite notes, bulk select (move/tag/delete), nested collections UI, assigning sources to collections, tag rename/merge, saved searches.
7. Export: note/source/collection to Markdown, DOCX or PDF; print stylesheet; copy a quote with citation.
8. Sync between tablet and PC beyond manual JSON merge (File System Access API folder sync, or Drive/WebDAV), plus automatic periodic backup reminder visible outside Settings.
9. Keyboard shortcuts cheat-sheet (new note, save, search), and Word-like shortcuts (Ctrl+K link, Ctrl+Alt+1..3 headings).
10. Word count / reading time, spell-check language hint (`lang="tr"` on the editor root).

---

## Top 15 (summary)

1. Kritik / data+pages-notes+editor: autosave has no `pagehide`/`visibilitychange` flush, and a failed write drops the patch silently (`NotePage.tsx:59-81`).
2. Kritik / pages-library+data: source deletion = two inverted `window.confirm`s, permanently deletes notes + PDF blob, no undo.
3. Kritik / backup: PDFs base64-embedded in one JSON; restore via `file.text()`+`JSON.parse` cannot work for large libraries on iPad.
4. Yüksek / backup: `build()` 2-minute cache hands out a stale backup and marks it as fresh (`SettingsPage.tsx:103`).
5. Yüksek / pwa-config+shell: skipWaiting/clientsClaim without update UX -> lazy-chunk 404 after deploy and no ErrorBoundary -> white screen.
6. Yüksek / pages-notes: `TagPage` double `decodeURIComponent` throws on `%` in tags -> blank app.
7. Yüksek / data+shell: Sidebar `useAllTags` re-scans all full notes on every autosave write.
8. Yüksek / pages-notes+data: note lists load full content for every note, render all, ordered by createdAt only; needs content split + virtualization + sort.
9. Yüksek / pdf: no pinch-to-zoom/touch-action; text selection on iPad lacks `endOfContent` guard (verify), floating bar vs native callout.
10. Yüksek / pdf+pages-library: PDF text indexing is parallel, fire-and-forget, never resumed -> silently partial search; scanned PDFs unflagged.
11. Yüksek / pages-library: PDF upload has no catch (quota/corrupt), no duplicate or storage check.
12. Yüksek / search: index stale after other-tab edits/restore (count-only reconcile, hooks per connection), double-stores all PDF text in memory, full rebuild every session.
13. Yüksek / backup+data: restore has no safety snapshot, no referential integrity checks; merge is add-only for collections, resurrects deletions, whole-record LWW with clock skew.
14. Yüksek / shell: `<main>` scroll position persists across routes (notes open scrolled down).
15. Orta / pdf: zoom shows stale/mis-scaled canvas until re-render, replaced canvases not zeroed (iOS memory), pdf.js cMaps/fonts/wasm not bundled for offline.
