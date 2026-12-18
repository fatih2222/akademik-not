@echo off
rem Video review by Gemini (Antigravity CLI, agy) of the recordings from `npm run flows`.
rem Read-only: plan mode, write and command tools denied. Writes the findings to shots\video-review.md.
rem Run from the repo root in the user's own shell (agy and its sign-in live there): scripts\review-video.cmd
cd /d "%~dp0.."
if not exist shots\videos\01-add-book.webm (
  echo Run "npm run flows" first.
  exit /b 1
)
agy -p "Watch each of these six videos in this workspace from start to end: shots/videos/01-add-book.webm, shots/videos/02-pdf-scroll.webm, shots/videos/03-slash-note.webm, shots/videos/04-sidebar-palette.webm, shots/videos/05-dark-theme.webm, shots/videos/06-search.webm. Watch them with attention to motion. They are screen recordings (1200x640) of real flows in Akademik Not, a Turkish academic note-taking PWA used on an Android tablet, styled to feel like a premium Apple iPadOS app; the file name says the flow (add a book, turn PDF pages, write a note with the slash menu, open and close the sidebar and command palette, switch to dark theme, search). Review them as a senior Apple interaction designer. Report only problems a still screenshot cannot show: jank or stutter, flicker or flashes of unstyled or empty content, layout jumps and shifts, elements overlapping during transitions, text that is unreadable while moving, confusing or missing transitions and feedback. For each item: video file name, timestamp (m:ss), what happens, why it is a problem, a specific fix, severity (yuksek/orta/dusuk). Order by severity, at most 15 items. If you cannot actually see the video frames, say so plainly at the top instead of guessing. Skip praise and generic advice. Do not edit any file and do not run commands. Write the answer in Turkish, as Markdown." --model gemini-4-neon-medium --mode plan --settings scripts\agy-review-settings.json > shots\video-review.md 2> shots\video-review.err.txt
echo exit=%errorlevel%
