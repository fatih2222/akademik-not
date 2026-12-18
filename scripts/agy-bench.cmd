@echo off
rem Benchmark one agy model on .agy\bench\task.md: quota before/after, time, tokens, diff (incl. new files).
rem Usage (repo root, user's shell, CLEAN git tree): scripts\agy-bench.cmd <model>
rem Afterwards src\ is restored: tracked changes reverted, files the worker created removed.
cd /d "%~dp0.."
set OUT=.agy\bench\%1
agy usage --json > %OUT%-before.json
echo start=%time% > %OUT%-time.txt
agy -p "Read .agy/bench/task.md (UTF-8) and carry it out in this workspace, following AGENTS.md. Your final message is your report: files changed, checks run and their result, what you did not do. Never commit or push." --model %1 --mode auto --settings scripts\agy-worker-settings.json --output-format json > %OUT%-run.json 2> %OUT%-err.txt
echo end=%time% >> %OUT%-time.txt
agy usage --json > %OUT%-after.json
git add -N src
git diff > %OUT%.diff
git reset -q src
git checkout -- src
git clean -fdq src
echo exit=%errorlevel% model=%1
