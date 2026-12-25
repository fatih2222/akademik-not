# Şerh (formerly Akademik Not) — notes for Claude

The app was renamed Şerh on 2026-12-21. The URL (`/akademik-not/`), the backup `app` id `akademik-not` and the Drive folder "Akademik Not Yedekleri" keep the old name on purpose: changing them would cut users off from their data and backups.

Local-first academic note-taking PWA (books + PDFs) for a Turkish user who mainly uses an Android tablet.
UI text Turkish; code, identifiers and comments English. Talk to the user in Turkish.

- Live: https://fatih2222.github.io/akademik-not/ (GitHub Pages, base `/akademik-not/`)
- Repo: https://github.com/fatih2222/akademik-not (public)
- Architecture, contracts, data model: `docs/ARCHITECTURE.md` (read it before changing code)
- **Status: 1.0 released 2026-12-21 (final).** The user now uses the app and only reports bugs: fix bugs, keep
  changes small, no redesigns or new features unless asked. Version shown in Ayarlar ("Sürüm 1.0"), `package.json`
  and the diagnostics build string (`vite.config.ts` `__APP_BUILD__`); bump all three for a release.

## Commands
- `npm run dev` · `npm run typecheck` · `npm run lint` · `npm test` (Vitest) · `npm run build`
- `npx playwright test` — tablet smoke tests against the production build (needs `npm run build` first)
- The five above must pass before handing work back. CI runs them on every push to `main` and only then deploys.
- `npm run shots` saves every main screen (light + dark, 1200×640) to `shots/` (phone 390×844 to `shots/phone/`); `npm run review` has Gemini critique
  them into `shots/review.md` (read-only). `npm run flows` records 6 app flows (1200×640) to `shots/videos/*.webm`;
  `npm run review-video` has Gemini 4 Neon watch them into `shots/video-review.md` (~1% weekly Gemini quota per run;
  verify its claims, about half were recording artifacts or misreads). `scripts\agy.cmd <model> <plan|auto>` hands `.agy/task.md` to an
  Antigravity worker, which writes `.agy/report.md`. Run both in the user's own shell (run_in_terminal):
  `agy` and its Google sign-in are not visible to this app's Bash.

## Stack
React 19, TypeScript 7 (`erasableSyntaxOnly`: no enums, no constructor parameter properties), Vite 8,
react-router 7, Dexie 4 (IndexedDB, schema v3), TipTap 3, pdfjs-dist, MiniSearch, tesseract.js (OCR, lazy),
docx (export, lazy), vite-plugin-pwa, Playwright.

## Model routing (price/performance)
Two separate budgets: the user's **Claude plan** (tight, protect it) and their **Google AI Pro** via Antigravity
(`agy usage` shows it; a Gemini pool and a separate Claude pool, each with 5-hour and weekly limits).
Main session: plans, writes `.agy/task.md`, reviews `git diff`, runs ALL checks (incl. CI's dev-only Playwright set),
commits. Pick its model and effort at the start (changing effort midway can throw away the prompt cache):
- Sonnet 5.6 `medium`: a small, well-scoped fix (`low` for text or colour tweaks).
- Opus 5.6 `medium`: multi-file or unclear work, orchestrating workers. `high`: hard bugs, edge cases, anything touching
  Dexie schema, backup/merge, Drive or the draft journal. `xhigh` only after `high` fell short; `max` only when the user asks.

Antigravity workers, measured 2026-12-18 (`scripts\agy-bench.cmd`), weekly quota per run (its Claude models are still 5.5;
no 5.6 there as of 2026-12-25, `agy models`):
| model | small CSS task | complex task (Markdown parser, ~600-1000 lines) | complex: 5-hour quota |
|---|---|---|---|
| Gemini 4 Hydrogen | 0.11% | 0.31%, 2.5 min | 0.6% |
| Gemini 4 Neon | 1.94% | 0.62%, 4 min | 3.2% |
| Claude Sonnet 5.5 | 1.85% | 10.05%, 4 min | 20% |
| Claude Opus 5.5 (low) | 6.2% | 14.7%, 4 min | 29% |
On both tasks every model was equally correct (complex: all passed 39/39 hidden acceptance tests incl. round
trips, clean typecheck/lint, same speed); Claude's code was more compact. Quality came from a precise spec, not
from the model. Workers' output is still never final: on the CSS task all four broke a rule a test caught.
1. Small fix / debugging / anything about 10 tool calls settle: do it here. A worker costs the main session
   about 5 calls itself (task, run, wait, read report + diff, checks), each re-sending this whole context, so it
   only pays off when the work would take clearly more than that here (exploring several files, iterating).
2. Implementation: write `.agy/task.md` as a precise spec (exact files, names, rules, edge cases), keep
   acceptance tests of your own outside the repo, then `scripts\agy.cmd gemini-4-hydrogen-medium auto`.
   If it fails, `gemini-4-neon-medium` (same cheap pool). Claude Sonnet 5.5 via agy only when both fail or
   the Gemini pool is out: a complex task costs ~20% of its 5-hour window. Opus via agy only when asked.
   One worker at a time per set of files.
3. Visual review: `npm run review` (Gemini 4 Neon). Bulk reading, logs, codebase questions:
   `gemini-4-hydrogen-low` in `plan` mode. Second-opinion code review: `gemini-4-neon-medium` (`plan`).
4. Claude Code subagents (Claude plan) only when the work needs this app's tools (browser pane, terminal,
   Playwright loop) or Google quota is out: Haiku 5.5 search/mechanical, Sonnet 5.6 (`medium`) normal work.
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

## Already built (don't re-propose)
Google Drive backup (OAuth, automatic backup), pen input on PDFs (highlighter, eraser, palm rejection) and
drawing blocks in notes, PDF "Sayfa sayfa" swipe page turns, Markdown import (Notlar → İçe aktar, Ayarlar →
Yedekleme; pasted Markdown only offers "Biçimlendir"; 2026-12-21). 1.0 "Mürekkep" look (ink-indigo, warm paper,
serif headings, soft-tint selection) and the "A + highlighter" logo/icon set (`scripts/generate-icons.mjs`,
`AppLogo`); the 15 items of the 2026-12-21 `shots/review.md` were fixed in 1.0 or kept as design choices (#6 chips vs
segmented filters, #9 left-aligned note column).

## Open ideas (not started)
- Drive "another device has newer changes — Al" banner, using the existing merge (recipe in `PLAN-sonraki-tur.md`).
- Fully automatic Drive sync: only after the banner; a silent merge bug would look like data loss.
- Handwriting to text: no good free offline Turkish recognizer in the browser; needs research first.
- Obsidian links and images in Markdown import, once import has been used for a while.
