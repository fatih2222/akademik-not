// Generates every app icon from one design (Şerh): an ink-indigo tile with a cream fountain-pen nib
// and an amber ink stroke under it. Run: node scripts/generate-icons.mjs
// Writes public/favicon.svg, public/apple-touch-icon.png and public/icons/*. Keep in sync with
// src/components/ui/AppLogo.tsx (same paths, same colours).
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const TOP = '#3d55e8'
const BOTTOM = '#17217a'
const MARK = '#fffbf2'
const HIGHLIGHT = '#ffc53d'

const gradient = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${TOP}"/><stop offset="1" stop-color="${BOTTOM}"/></linearGradient></defs>`
// The nib's slit and breather hole are cut out with a mask, so the silhouette also works as a monochrome icon.
const glyph = (mark = MARK, bar = HIGHLIGHT) =>
  `<g transform="translate(32 31.25) scale(0.86) translate(-32 -33.75)">` +
  `<mask id="nib"><rect width="64" height="64" fill="#fff"/><path d="M32 36.5 V52.5" stroke="#000" stroke-width="1.6" stroke-linecap="round"/><circle cx="32" cy="34.5" r="2.3" fill="#000"/></mask>` +
  `<path d="M32 53.75 L21 34.5 C20.25 33 20.5 31.25 21.75 30 L29 20.75 V14 H35 V20.75 L42.25 30 C43.5 31.25 43.75 33 43 34.5 Z" fill="${mark}" mask="url(#nib)"/>` +
  `<path d="M22 58.75 C27.75 55.75 36.25 60.75 42 57.25" fill="none" stroke="${bar}" stroke-width="2.8" stroke-linecap="round"/></g>`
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
