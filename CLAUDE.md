# Akademik Not — notes for Claude

Local-first academic note-taking PWA (books + PDFs) for a Turkish user who mainly uses an Android tablet.
UI text Turkish; code, identifiers and comments English. Talk to the user in Turkish.

- Live: https://fatih2222.github.io/akademik-not/ (GitHub Pages, base `/akademik-not/`)
- Repo: https://github.com/fatih2222/akademik-not (public)
- Architecture, contracts, data model: `docs/ARCHITECTURE.md` (read it before changing code)

## Commands
- `npm run dev` · `npm run typecheck` · `npm run lint` · `npm test` (Vitest) · `npm run build`
- `npx playwright test` — tablet smoke tests against the production build (needs `npm run build` first)
- The five above must pass before handing work back. CI runs them on every push to `main` and only then deploys.
- `npm run shots` saves every main screen (light + dark, 1200×640) to `shots/`; `npm run review` has Gemini critique
  them into `shots/review.md` (read-only). `scripts\agy.cmd <model> <plan|auto>` hands `.agy/task.md` to an
  Antigravity worker, which writes `.agy/report.md`. Run both in the user's own shell (run_in_terminal):
  `agy` and its Google sign-in are not visible to this app's Bash.

## Stack
React 19, TypeScript 7 (`erasableSyntaxOnly`: no enums, no constructor parameter properties), Vite 8,
react-router 7, Dexie 4 (IndexedDB, schema v3), TipTap 3, pdfjs-dist, MiniSearch, tesseract.js (OCR, lazy),
docx (export, lazy), vite-plugin-pwa, Playwright.

## Model routing (price/performance)
Two separate budgets: the user's **Claude plan** (tight, protect it) and their **Google AI Pro** via Antigravity
(`agy`; separate pools for Gemini and for Claude models, cheap in practice). Main session = Opus 5.5 orchestrator:
plans, briefs, verifies diffs and tests, commits. Route work to the cheapest tier that does it well:
1. Small fix / debugging / anything a few tool calls settle: do it here, no worker.
2. Well-specified implementation with clear file ownership: agy worker `claude-sonnet-5-5-medium` (`auto`),
   on Google quota. One worker at a time per set of files; then review `git diff` and run the checks here.
3. Visual review of screenshots: `npm run review` (Gemini 4 Neon). Bulk reading, logs, docs, codebase
   questions: agy `gemini-4-hydrogen-low` (`plan`). Second-opinion code review: `gemini-4-neon-medium` (`plan`).
4. Claude Code subagents (Claude plan) only when the work needs this app's tools (browser pane, terminal,
   Playwright loop) or Google quota is out: Haiku 5.5 for search/mechanical, Sonnet 5.5 for normal work.
   Opus/Fable subagents only when the user asks.
Never let an agy worker commit, push or touch configs (`AGENTS.md` says so). Prefer fresh sessions per task:
a long main context is the biggest cost on the Claude plan.

## Working agreements
- Ask "GitHub'a yükleyeyim mi?" before every push; push only after the user says yes. After deploy,
  the app updates itself silently when reopened (no update banner).
- Agents never commit; the main session commits. Git author uses the GitHub noreply email.
- Every note edit is mirrored to a localStorage journal (`src/components/notes/draftJournal.ts`); keep it.
- One way to add a note: `useNoteComposer().open(...)` from `src/components/compose`.
- Diagnostics: Ayarlar → Tanılama gives a copyable report; ask the user for it when something breaks on the tablet.

## Open ideas (not started)
Google Drive sync, pen/handwriting input, PDF swipe page turns (viewer is continuous scroll).
