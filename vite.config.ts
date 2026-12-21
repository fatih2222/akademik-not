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
    __APP_BUILD__: JSON.stringify(`1.0 · ${process.env.GITHUB_SHA?.slice(0, 7) ?? 'yerel'} · ${new Date().toISOString().slice(0, 16)}`),
  },
  plugins: [
    react(),
    VitePWA({
      // 'prompt' mode, but UpdatePrompt applies a waiting update by itself (silently, never while
      // the user is typing, pending edits flushed first). There is no update button.
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'icons/favicon-32.png'],
      workbox: {
        // pdf.js character maps (~170 files, mostly CJK) are not precached: fetched on demand and then
        // kept for offline use by the runtime cache below.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,woff2,pfb,ttf,wasm}'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith('.bcmap'),
            handler: 'CacheFirst',
            options: { cacheName: 'pdf-cmaps', expiration: { maxEntries: 200 } },
          },
          {
            // tesseract.js worker + wasm core from jsdelivr: kept so OCR works offline after first use
            // (language data is cached by tesseract itself in IndexedDB).
            urlPattern: ({ url }) => url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('tesseract'),
            handler: 'CacheFirst',
            options: { cacheName: 'tesseract', expiration: { maxEntries: 20 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        importScripts: ['share-target-sw.js'],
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
        orientation: 'any',
        display_override: ['standalone', 'minimal-ui'],
        shortcuts: [
          { name: 'Yeni not', short_name: 'Yeni not', url: './?yeni=1' },
          { name: 'Kitaplık', short_name: 'Kitaplık', url: './sources' },
          { name: 'Tüm Notlar', short_name: 'Notlar', url: './notes' },
          { name: 'Ara', url: './search' },
        ],
        share_target: {
          action: './share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'files', accept: ['application/pdf', '.pdf'] }] },
        },
        start_url: './',
        scope: './',
        display: 'standalone',
        theme_color: '#f4f3ef',
        background_color: '#f4f3ef',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-512-monochrome.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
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
