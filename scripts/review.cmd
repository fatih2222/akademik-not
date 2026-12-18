@echo off
rem Visual review by Gemini (Antigravity CLI, agy) of the screenshots from `npm run shots`.
rem Read-only: plan mode, write and command tools denied. Writes the findings to shots\review.md.
rem Run from the repo root in the user's own shell (agy and its sign-in live there): scripts\review.cmd
cd /d "%~dp0.."
if not exist shots\light-01-home.png (
  echo Run "npm run shots" first.
  exit /b 1
)
agy -p "Open and look at every PNG image in the shots folder of this workspace (file names say theme light/dark and screen). They are screenshots of Akademik Not, a Turkish academic note-taking PWA used on an Android tablet (1200x640), styled to feel like a premium Apple iPadOS app. Review them as a senior Apple product designer. List concrete visual problems only: misalignment, inconsistent spacing, clipped or truncated text, weak contrast, awkward hierarchy, elements that look broken or unfinished, inconsistencies between screens or between light and dark. For each: file name, where on screen, what is wrong, a specific fix, severity (yuksek/orta/dusuk). Order by severity, at most 15 items. Skip praise and generic advice. Do not edit any file and do not run commands. Write the answer in Turkish, as Markdown." --model gemini-4-neon-medium --mode plan --settings scripts\agy-review-settings.json > shots\review.md
echo exit=%errorlevel%
