// Generates every app icon from one design (1.0 "Mürekkep" mark): an ink-indigo tile with a white "A"
// whose crossbar is an amber highlighter stroke. Run: node scripts/generate-icons.mjs
// Writes public/favicon.svg, public/apple-touch-icon.png and public/icons/*. Keep in sync with
// src/components/ui/AppLogo.tsx (same paths, same colours).
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const TOP = '#3d55e8'
const BOTTOM = '#17217a'
const MARK = '#ffffff'
const HIGHLIGHT = '#ffc53d'

const gradient = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${TOP}"/><stop offset="1" stop-color="${BOTTOM}"/></linearGradient></defs>`
const glyph = (mark = MARK, bar = HIGHLIGHT) =>
  `<rect x="15" y="35" width="34" height="8" rx="2.5" fill="${bar}" transform="rotate(-5 32 39)"/>` +
  `<path d="M18.5 50 L32 14.5 L45.5 50" fill="none" stroke="${mark}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
const scaled = (scale, inner) => `<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${inner}</g>`
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`

// Rounded tile (purpose "any", favicon). Glyph a touch smaller so it breathes inside the rounded corners.
const rounded = svg(`${gradient}<rect width="64" height="64" rx="15" fill="url(#g)"/>${scaled(0.96, glyph())}`)
// Full-bleed square, glyph (farthest point 22.5 units from the centre) inside the 25.6-unit safe circle (maskable: the launcher cuts its own shape).
const full = (scale) => svg(`${gradient}<rect width="64" height="64" fill="url(#g)"/>${scaled(scale, glyph())}`)
// Android 13+ themed icon: a single-colour silhouette on transparent (the launcher tints it).
const monochrome = svg(scaled(0.86, glyph('#ffffff', '#ffffff')))

const png = (source, size, file) => sharp(Buffer.from(source), { density: 768 }).resize(size, size).png().toFile(file)

mkdirSync('public/icons', { recursive: true })
writeFileSync('public/favicon.svg', `${rounded}\n`)
await png(rounded, 192, 'public/icons/icon-192.png')
await png(rounded, 512, 'public/icons/icon-512.png')
await png(full(0.86), 192, 'public/icons/icon-192-maskable.png')
await png(full(0.86), 512, 'public/icons/icon-512-maskable.png')
await png(monochrome, 512, 'public/icons/icon-512-monochrome.png')
await png(full(0.9), 180, 'public/apple-touch-icon.png')
await png(rounded, 32, 'public/icons/favicon-32.png')
console.log('icons written')
