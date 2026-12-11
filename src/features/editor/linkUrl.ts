export type LinkUrlResult = { ok: true; url: string } | { ok: false; reason: 'empty' | 'unsafe' | 'invalid' }

const ALLOWED_SCHEMES = new Set(['http', 'https', 'mailto', 'tel'])

/**
 * Normalise what a user typed into a safe link target:
 * - rejects javascript:, data:, vbscript: and any other non-web scheme (also when obfuscated with
 *   whitespace / control characters),
 * - adds `https://` when no scheme is given, `mailto:` for e-mail addresses,
 * - keeps `#anchors` and `/paths` as they are.
 */
export function normalizeLinkUrl(input: string): LinkUrlResult {
  const trimmed = input.trim()
  if (!trimmed) return { ok: false, reason: 'empty' }
  // Browsers strip tabs/newlines inside URLs, so "java\nscript:" would still execute.
  const probe = Array.from(trimmed).filter((ch) => { const c = ch.charCodeAt(0); return c > 0x20 && (c < 0x7f || c > 0x9f) }).join("")
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(probe)
  const looksLikeHostPort = /^[^/\s:@]+:\d+(\/|$)/.test(probe)
  if (scheme && !looksLikeHostPort) {
    return ALLOWED_SCHEMES.has(scheme[1].toLowerCase()) ? check(probe) : { ok: false, reason: 'unsafe' }
  }
  if (/\s/.test(trimmed)) return { ok: false, reason: 'invalid' }
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return { ok: true, url: trimmed }
  }
  if (trimmed.startsWith('//')) return check(`https:${trimmed}`)
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(trimmed)) return check(`mailto:${trimmed}`)
  return check(`https://${trimmed}`)
}

function check(url: string): LinkUrlResult {
  try {
    const parsed = new URL(url)
    if (!ALLOWED_SCHEMES.has(parsed.protocol.slice(0, -1))) return { ok: false, reason: 'unsafe' }
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.hostname) {
      return { ok: false, reason: 'invalid' }
    }
    return { ok: true, url }
  } catch {
    return { ok: false, reason: 'invalid' }
  }
}
