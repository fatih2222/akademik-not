// Generates PNG icons from public/favicon.svg design. Run: node scripts/generate-icons.mjs
import sharp from 'sharp'

const BG = '#2f5d62'
const PAGE = '#faf8f4'
const glyph = `<path d="M18 16h24a6 6 0 0 1 6 6v26H24a6 6 0 0 1-6-6z" fill="${PAGE}"/><path d="M24 26h18M24 33h18M24 40h12" stroke="${BG}" stroke-width="3" stroke-linecap="round"/>`
// rounded icon (purpose any)
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${BG}"/>${glyph}</svg>`
// full-bleed, glyph scaled to 70% (safe zone) for maskable / apple touch
const full = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${BG}"/><g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${glyph}</g></svg>`

const out = async (svg, size, file) =>
  sharp(Buffer.from(svg), { density: 512 }).resize(size, size).flatten({ background: BG }).png().toFile(file)

const outAny = async (svg, size, file) => sharp(Buffer.from(svg), { density: 512 }).resize(size, size).png().toFile(file)
await outAny(rounded, 192, 'public/icons/icon-192.png')
await outAny(rounded, 512, 'public/icons/icon-512.png')
await out(full(0.7), 512, 'public/icons/icon-512-maskable.png')
await out(full(0.9), 180, 'public/apple-touch-icon.png')
