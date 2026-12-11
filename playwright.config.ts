import { defineConfig, devices } from '@playwright/test'

// Smoke tests against the production build (service worker on), in Android-tablet emulation.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:4174/akademik-not/', ...devices['Galaxy Tab S4'] },
  webServer: {
    command: 'npx vite preview --port 4174 --strictPort',
    url: 'http://localhost:4174/akademik-not/',
    reuseExistingServer: false,
  },
})
