import { copyFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages has no rewrites: serve index.html as 404.html for SPA deep links
// and disable Jekyll processing.
function githubPagesPlugin(): Plugin {
  let outDir = 'dist'
  return {
    name: 'github-pages-spa',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html'))
      writeFileSync(resolve(outDir, '.nojekyll'), '')
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/akademik-not/' : '/',
  define: {
    __APP_BUILD__: JSON.stringify(`${process.env.GITHUB_SHA?.slice(0, 7) ?? 'yerel'} · ${new Date().toISOString().slice(0, 16)}`),
  },
  plugins: [
    react(),
    VitePWA({
      // 'prompt': the new service worker waits until the user taps "Güncelle" (see UpdatePrompt),
      // so a deploy never swaps chunks under an open editor. Pending edits are flushed first.
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,woff2,bcmap,pfb,ttf,wasm}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
        navigateFallback: 'index.html',
      },
      manifest: {
        name: 'Akademik Not',
        short_name: 'Akademik Not',
        description: 'Kitap ve PDF notların, düzenli ve kolay bulunur',
        lang: 'tr',
        id: '/akademik-not/',
        categories: ['education', 'productivity'],
        shortcuts: [
          { name: 'Tüm Notlar', short_name: 'Notlar', url: './notes' },
          { name: 'Ara', url: './search' },
        ],
        start_url: './',
        scope: './',
        display: 'standalone',
        theme_color: '#faf8f4',
        background_color: '#faf8f4',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
    githubPagesPlugin(),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
}))
