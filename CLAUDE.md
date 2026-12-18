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
(`agy usage` shows it; a Gemini pool and a separate Claude pool, each with 5-hour and weekly limits).
Main session = Opus 5.5 orchestrator: plans, writes `.agy/task.md`, reviews `git diff`, runs ALL checks
(incl. CI's dev-only Playwright set), commits. Measured 2026-12-18 on one small CSS task, weekly quota per run:
Gemini 4 Hydrogen 0.11% (41 s), Claude Sonnet 5.5 1.85% (22 s), Gemini 4 Neon 1.94% (75 s), Claude Opus 5.5 6.2%.
All four solved it equally; all four also broke one rule a test caught, so workers' output is never final.
1. Small fix / debugging / anything about 10 tool calls settle: do it here. A worker costs the main session
   about 5 calls itself (task, run, wait, read report + diff, checks), each re-sending this whole context, so it
   only pays off when the work would take clearly more than that here (exploring several files, iterating).
2. Implementation with a precise task and file list: `scripts\agy.cmd gemini-4-hydrogen-medium auto` first
   (cheapest by far). Escalate to `claude-sonnet-5-5-medium` (other pool) when Hydrogen fails or the task is
   subtle (editor, data, PDF logic). One worker at a time per set of files.
3. Visual review: `npm run review` (Gemini 4 Neon). Bulk reading, logs, codebase questions:
   `gemini-4-hydrogen-low` in `plan` mode. Second-opinion code review: `gemini-4-neon-medium` (`plan`).
4. Claude Code subagents (Claude plan) only when the work needs this app's tools (browser pane, terminal,
   Playwright loop) or Google quota is out: Haiku 5.5 search/mechanical, Sonnet 5.5 normal work.
   Opus 5.5 via agy or Opus/Fable subagents only when the user asks.
Workers run `npm.cmd run typecheck` / `run lint` / `test` themselves (`scripts/agy-worker-settings.json`: only those
three allowed; git, gh, npx and package installs denied; tested 2026-12-18). Playwright and the final check stay
here. Workers never commit, push or touch configs (`AGENTS.md`). `scripts\agy-bench.cmd <model>` re-measures a
model on `.agy/bench/task.md`. Prefer fresh sessions per task: a long main context is the biggest Claude cost.

## Working agreements
- Ask "GitHub'a yükleyeyim mi?" before every push; push only after the user says yes. After deploy,
  the app updates itself silently when reopened (no update banner).
- Agents never commit; the main session commits. Git author uses the GitHub noreply email.
- Every note edit is mirrored to a localStorage journal (`src/components/notes/draftJournal.ts`); keep it.
- One way to add a note: `useNoteComposer().open(...)` from `src/components/compose`.
- Diagnostics: Ayarlar → Tanılama gives a copyable report; ask the user for it when something breaks on the tablet.

## Open ideas (not started)
Google Drive sync, pen/handwriting input, PDF swipe page turns (viewer is continuous scroll).
