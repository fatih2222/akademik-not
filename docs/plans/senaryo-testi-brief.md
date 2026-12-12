# Usability scenario test — Akademik Not (READ-ONLY on the code)

Project: C:\Users\Fatih\Desktop\Not Uygulaması — a local-first academic note PWA (Turkish UI).
Read CLAUDE.md and skim docs/ARCHITECTURE.md (page tree = notes nested via parentId; reader; note
panel; print/PDF export). The real user reads on an Honor MagicPad 2 tablet in landscape
(1200x768, touch + stylus + keyboard cover). You act as that user and look for every friction,
bug and confusing step. You do NOT fix anything: never edit files under src/, never commit.

## How to drive the app
- Write ONE temporary Playwright spec `e2e/hunt-zz-<your scenario id>.spec.ts` that drives the app
  through the UI like a real user (clicks, typing, keyboard). Use the dev server:
  `PW_DEV=1 PW_PORT=<your port> npx playwright test e2e/hunt-zz-<id>.spec.ts --project=magicpad-landscape`
  Use test.setTimeout generously. Iterate on the spec as you explore; when you get stuck in the UI,
  that IS a finding (write down what you tried), then work around it and continue.
- Prefer the UI. Only use `page.evaluate(() => import('/src/...'))` to READ state for verification
  (e.g. check parentId of notes), never to create the content the scenario is about.
- Helpers: e2e/helpers/pdf.ts (makePdf, openPdf, goToPage, …), e2e/hunt-pdf.spec.ts and
  e2e/hunt-notes.spec.ts show working locators. For the PDF export, stub print like
  e2e/hunt-print.spec.ts does to capture the generated HTML, save it to your output folder and
  screenshot it (setContent at 794 wide, full page).
- Take screenshots at every important step into your output folder (below). Look at them (Read
  tool) — judge layout, clipping, overlap, readability, wasted space, touch-target sizes.
- Delete your temporary spec at the end. Do not modify other specs or config.

## The content to create (same structure in every scenario)
A study of one book (or topic) organised as a tree:
- 3 topic notes (konu başlıkları), e.g. "1. Bölüm — …", "2. Bölüm — …", "3. Bölüm — …"
- under each topic 2–3 sub-notes (alt başlıklar), and under one sub-note one more level
- each note gets real-looking Turkish text (a few paragraphs, a list, a quote; in one note a table
  if the editor offers it), and where it makes sense a page range / page reference.
Then: find a note via search, reorder or move one sub-note to another topic, rename one, delete one
and restore it from the trash, and export the top topic (and/or the whole book) as PDF via
"PDF olarak kaydet" with sub-notes included, and check the note tree and page breaks in the output.

## Report (Turkish is NOT needed; English, concise, max ~500 words)
1. What worked well.
2. Problems found, most severe first. For each: what you did, what happened, what you expected,
   screenshot file name, and how sure you are (bug / UX friction / suggestion).
3. Steps that were impossible or needed a workaround.
Output folder: C:\Users\Fatih\AppData\Local\Temp\claude\s\906408430502\scratchpad\scen-<id>\
