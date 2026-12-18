# Akademik Not — notes for Claude

Local-first academic note-taking PWA (books + PDFs) for a Turkish user who mainly uses an Android tablet.
UI text Turkish; code, identifiers and comments English. Talk to the user in Turkish.

- Live: https://fatih2222.github.io/akademik-not/ (GitHub Pages, base `/akademik-not/`)
- Repo: https://github.com/fatih2222/akademik-not (public)
- Architecture, contracts, data model: `docs/ARCHITECTURE.md` (read it before changing code)

## Commands
- `npm run dev` · `npm run typecheck` · `npm run lint` · `npm test` (Vitest) · `npm run build`
- `npx playwright test` — tablet smoke tests against the production build (needs `npm run build` first)
- `npm run shots` saves every main screen (light + dark, 1200×640) to `shots/`; `npm run review` then has Gemini
  (Antigravity CLI `agy`, user's Google AI Pro) critique them into `shots/review.md`, read-only. Run `review` in the
  user's own shell (run_in_terminal): `agy` and its sign-in are not visible to this app's Bash.
- All five must pass before handing work back. CI runs them on every push to `main` and only then deploys.

## Stack
React 19, TypeScript 7 (`erasableSyntaxOnly`: no enums, no constructor parameter properties), Vite 8,
react-router 7, Dexie 4 (IndexedDB, schema v3), TipTap 3, pdfjs-dist, MiniSearch, tesseract.js (OCR, lazy),
docx (export, lazy), vite-plugin-pwa, Playwright.

## Working agreements
- Ask "GitHub'a yükleyeyim mi?" before every push; push only after the user says yes. After deploy,
  the app updates itself silently when reopened (no update banner).
- The user's usage limit is tight: do small fixes and debugging directly; use subagents only for large,
  separable work, with narrow briefs and explicit file ownership; Sonnet/Haiku where enough.
- Agents never commit; the main session commits. Git author uses the GitHub noreply email.
- Every note edit is mirrored to a localStorage journal (`src/components/notes/draftJournal.ts`); keep it.
- One way to add a note: `useNoteComposer().open(...)` from `src/components/compose`.
- Diagnostics: Ayarlar → Tanılama gives a copyable report; ask the user for it when something breaks on the tablet.

## Open ideas (not started)
Google Drive sync, pen/handwriting input, PDF swipe page turns (viewer is continuous scroll).
