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

// Smoke tests against the production build (service worker on), in Android-tablet emulation.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:4174/akademik-not/' },
  projects: [
    // Default: Galaxy Tab S4 runs every spec except the MagicPad-specific one.
    { name: 'tablet', use: { ...devices['Galaxy Tab S4'] }, testIgnore: /magicpad\.spec\.ts/ },
    // Honor MagicPad 2 (CSS viewport 1200x768 / 768x1200 at DPR 2.5).
    { name: 'magicpad-landscape', use: magicpad(1200, 768), testMatch: /(smoke|magicpad)\.spec\.ts/ },
    { name: 'magicpad-portrait', use: magicpad(768, 1200), testMatch: /(smoke|magicpad)\.spec\.ts/ },
  ],
  webServer: {
    command: 'npx vite preview --port 4174 --strictPort',
    url: 'http://localhost:4174/akademik-not/',
    reuseExistingServer: false,
  },
})
