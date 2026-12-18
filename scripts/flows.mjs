// Video tour for video review: runs e2e/flows.spec.ts on the dev server, writes shots/videos/*.webm.
import { rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

rmSync('shots/videos', { recursive: true, force: true })
const r = spawnSync('npx', ['playwright', 'test', '--project=flows', '--reporter=line', '--workers=1'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, PW_DEV: '1', FLOWS: '1' },
})
process.exit(r.status ?? 1)
