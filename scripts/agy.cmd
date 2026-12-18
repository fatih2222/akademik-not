@echo off
rem Hand a task to an Antigravity (agy) worker on the user's Google AI Pro quota.
rem Usage (repo root, user's own shell): scripts\agy.cmd <model> <plan|auto>
rem   model: e.g. claude-sonnet-5-5-medium, gemini-4-neon-medium, gemini-4-hydrogen-low (see: agy models)
rem   plan = read-only (research, review); auto = may edit workspace files (implementation).
rem The main session writes .agy\task.md first; the worker writes .agy\report.md; log in .agy\log.txt.
cd /d "%~dp0.."
if not exist .agy\task.md (
  echo Missing .agy\task.md
  exit /b 1
)
if exist .agy\report.md del .agy\report.md
agy -p "Read .agy/task.md (UTF-8) and carry it out in this workspace, following AGENTS.md. When done, write your report to .agy/report.md. Never commit or push." --model %1 --mode %2 --settings scripts\agy-worker-settings.json > .agy\log.txt 2>&1
echo exit=%errorlevel%
