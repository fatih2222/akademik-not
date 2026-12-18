@echo off
rem Benchmark one agy model on .agy\bench\task.md: quota before/after, time, tokens, diff, report.
rem Usage (repo root, user's shell, clean git tree): scripts\agy-bench.cmd <model>
cd /d "%~dp0.."
set OUT=.agy\bench\%1
agy usage --json > %OUT%-before.json
echo start=%time% > %OUT%-time.txt
agy -p "Read .agy/bench/task.md (UTF-8) and carry it out in this workspace, following AGENTS.md. Your final message is your report: files changed, what you did not do. Never commit or push." --model %1 --mode auto --settings scripts\agy-worker-settings.json --output-format json > %OUT%-run.json 2> %OUT%-err.txt
echo end=%time% >> %OUT%-time.txt
agy usage --json > %OUT%-after.json
git diff > %OUT%.diff
git checkout -- src
echo exit=%errorlevel% model=%1
