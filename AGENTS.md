# Instructions for Antigravity (agy) workers

You are a worker for the main Claude Code session. Before anything else read `CLAUDE.md` and
`docs/ARCHITECTURE.md`; their rules apply to you too.

- Do only the task in `.agy/task.md`. Touch only the files it names.
- Never commit, push, or change git state. Never edit `CLAUDE.md`, `AGENTS.md`, configs or `.github/`.
- UI text Turkish; code, identifiers and comments English. TypeScript `erasableSyntaxOnly`.
- Before reporting, run the checks and fix what they show until they pass: `npm.cmd run typecheck`, `npm.cmd run lint`,
  `npm.cmd test` (exactly these lines; PowerShell blocks `npm.ps1`). Nothing else is allowed: no installs, `npx`, `git`.
  Playwright is not available to you; say in the report which behaviour the main session should check in the browser.
- If something is unclear or out of scope, stop and say so in the report instead of guessing.
- End by writing `.agy/report.md`: what you changed (file list), what you did not do, anything to check.
