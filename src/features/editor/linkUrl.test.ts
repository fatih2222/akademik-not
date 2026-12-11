import { describe, expect, it } from 'vitest'
import { normalizeLinkUrl } from './linkUrl'

const url = (s: string) => {
  const r = normalizeLinkUrl(s)
  return r.ok ? r.url : r.reason
}

describe('normalizeLinkUrl', () => {
  it('adds https:// when the scheme is missing', () => {
    expect(url('example.com')).toBe('https://example.com')
    expect(url('  www.example.com/a?b=1 ')).toBe('https://www.example.com/a?b=1')
    expect(url('localhost:3000/x')).toBe('https://localhost:3000/x')
    expect(url('//cdn.example.com/a')).toBe('https://cdn.example.com/a')
  })
  it('keeps allowed schemes', () => {
    expect(url('http://a.org')).toBe('http://a.org')
    expect(url('HTTPS://A.org')).toBe('HTTPS://A.org')
    expect(url('mailto:a@b.co')).toBe('mailto:a@b.co')
    expect(url('tel:+905551112233')).toBe('tel:+905551112233')
  })
  it('turns e-mail addresses into mailto links', () => {
    expect(url('ali@uni.edu.tr')).toBe('mailto:ali@uni.edu.tr')
  })
  it('keeps anchors and absolute paths', () => {
    expect(url('#bolum-2')).toBe('#bolum-2')
    expect(url('/notes/12')).toBe('/notes/12')
  })
  it('rejects javascript:, data: and obfuscated variants', () => {
    expect(url('javascript:alert(1)')).toBe('unsafe')
    expect(url('JavaScript:alert(1)')).toBe('unsafe')
    expect(url(' java\nscript:alert(1)')).toBe('unsafe')
    expect(url('java\tscript:alert(1)')).toBe('unsafe')
    expect(url('data:text/html;base64,AAAA')).toBe('unsafe')
    expect(url('vbscript:msgbox(1)')).toBe('unsafe')
    expect(url('file:///etc/passwd')).toBe('unsafe')
  })
  it('rejects empty and malformed input', () => {
    expect(url('')).toBe('empty')
    expect(url('   ')).toBe('empty')
    expect(url('not a url')).toBe('invalid')
    expect(url('https://')).toBe('invalid')
  })
})
