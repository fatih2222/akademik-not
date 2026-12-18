import { defineConfig, devices } from '@playwright/test'

const MAGICPAD_UA =
  'Mozilla/5.0 (Linux; Android 15; HONOR MagicPad 2) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const magicpad = (width: number, height: number) => ({
  ...devices['Galaxy Tab S4'],
  userAgent: MAGICPAD_UA,
  viewport: { width, height },
  screen: { width, height },
  deviceScaleFactor: 2.5,
  isMobile: true,
  hasTouch: true,
})

// PW_PORT lets several runs share the machine; PW_DEV=1 tests the dev server (no build needed).
const PORT = Number(process.env.PW_PORT) || 4174
const DEV = process.env.PW_DEV === '1'
// Specs that seed data through /src imports need the dev server; the build run skips them.
const SIZES = /sizes\.spec\.ts/
// Screenshot tour for visual review (npm run shots), never part of the test run.
const SHOTS = /shots\.spec\.ts/
// Video tour for video review (npm run flows), never part of the test run.
const FLOWS = /flows\.spec\.ts/
const DEV_ONLY = /hunt-(library2?|notes|print|compose|subpage|ocr)\.spec\.ts/
const BASE = `http://localhost:${PORT}${DEV ? '/' : '/akademik-not/'}`

// Smoke tests against the production build (service worker on), in Android-tablet emulation.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { baseURL: BASE },
  projects: [
    // Default: Galaxy Tab S4 runs every spec except the MagicPad-specific one.
    { name: 'tablet', use: { ...devices['Galaxy Tab S4'] }, testIgnore: DEV ? [/magicpad\.spec\.ts/, SIZES, SHOTS, FLOWS] : [/magicpad\.spec\.ts/, SIZES, SHOTS, FLOWS, DEV_ONLY] },
    // Honor MagicPad 2 (CSS viewport 1200x768 / 768x1200 at DPR 2.5).
    { name: 'magicpad-landscape', use: magicpad(1200, 768), testMatch: /(smoke|magicpad|hunt-.*)\.spec\.ts/, testIgnore: DEV ? [] : [DEV_ONLY] },
    { name: 'magicpad-portrait', use: magicpad(768, 1200), testMatch: /(smoke|magicpad|hunt-.*)\.spec\.ts/, testIgnore: DEV ? [] : [DEV_ONLY] },
    // Proportional layout: the same pages at smaller landscape viewports (sizes.spec.ts only).
    { name: 'size-1200x640', use: magicpad(1200, 640), testMatch: SIZES },
    { name: 'size-1000x600', use: magicpad(1000, 600), testMatch: SIZES },
    { name: 'size-830x500', use: magicpad(830, 500), testMatch: SIZES },
    // The installed app on the user's MagicPad 2 (Tanılama: 800x491, DPR 3.75).
    // Only with SHOTS=1 (npm run shots), so plain test runs never pick it up.
    ...(process.env.SHOTS === '1' ? [{ name: 'shots', use: { ...magicpad(1200, 640), deviceScaleFactor: 1 }, testMatch: SHOTS }] : []),
    // Only with FLOWS=1 (npm run flows): records every flow at 1200x640.
    ...(process.env.FLOWS === '1' ? [{ name: 'flows', use: { ...magicpad(1200, 640), deviceScaleFactor: 1, video: { mode: 'on' as const, size: { width: 1200, height: 640 } } }, testMatch: FLOWS }] : []),
    { name: 'size-800x491', use: { ...magicpad(800, 491), deviceScaleFactor: 3.75 }, testMatch: SIZES },
  ],
  webServer: {
    command: DEV ? `npx vite --port ${PORT} --strictPort --bypass-lock` : `npx vite preview --port ${PORT} --strictPort`,
    url: BASE,
    timeout: 120_000,
    reuseExistingServer: false,
  },
})
