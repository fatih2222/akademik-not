// Screenshot tour for visual review: runs e2e/shots.spec.ts on the dev server, writes shots/*.png.
import { spawnSync } from 'node:child_process'

const r = spawnSync('npx', ['playwright', 'test', '--project=shots', '--reporter=line'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, PW_DEV: '1', SHOTS: '1' },
})
process.exit(r.status ?? 1)
