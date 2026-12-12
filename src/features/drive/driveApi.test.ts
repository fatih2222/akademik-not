import { describe, expect, it, vi } from 'vitest'
import { DriveClient, DriveError } from './driveApi'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

function mockFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  return vi.fn((url: RequestInfo | URL, init?: RequestInit) => Promise.resolve(handler(String(url), init ?? {})))
}

describe('DriveClient', () => {
  it('sends the bearer token and follows pagination', async () => {
    const f = mockFetch((url) => (url.includes('pageToken=n2') ? json({ files: [{ id: '2', name: 'b' }] }) : json({ files: [{ id: '1', name: 'a' }], nextPageToken: 'n2' })))
    const files = await new DriveClient('TOK', f as unknown as typeof fetch).list("name='x'")
    expect(files.map((x) => x.id)).toEqual(['1', '2'])
    const headers = f.mock.calls[0][1]!.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer TOK')
  })

  it('reuses existing folders and creates missing ones', async () => {
    const created: string[] = []
    const f = mockFetch((url, init) => {
      if (init.method === 'POST') {
        created.push((JSON.parse(String(init.body)) as { name: string }).name)
        return json({ id: 'new-' + created.length })
      }
      return decodeURIComponent(url).includes("name='dosyalar'") ? json({ files: [] }) : json({ files: [{ id: 'root', name: 'Akademik Not Yedekleri' }] })
    })
    const r = await new DriveClient('T', f as unknown as typeof fetch).ensureFolders()
    expect(r).toEqual({ rootId: 'root', filesId: 'new-1' })
    expect(created).toEqual(['dosyalar'])
  })

  it('uploads small files multipart with parents and app properties', async () => {
    const f = mockFetch(() => json({ id: 'u1' }))
    const id = await new DriveClient('T', f as unknown as typeof fetch).upload({ name: 'n.zip', parents: ['p'], appProperties: { kind: 'backup' } }, new Blob(['abc']))
    expect(id).toBe('u1')
    const [url, init] = f.mock.calls[0]
    expect(String(url)).toContain('uploadType=multipart')
    const body = await (init!.body as Blob).text()
    expect(body).toContain('"parents":["p"]')
    expect(body).toContain('"app":"akademik-not"')
  })

  it('uploads large files in resumable chunks', async () => {
    const big = new Blob([new Uint8Array(9 * 1024 * 1024)])
    const calls: string[] = []
    const f = mockFetch((url, init) => {
      if (url.includes('uploadType=resumable')) return new Response(null, { status: 200, headers: { Location: 'https://upload.example/session' } })
      calls.push(String((init.headers as Record<string, string>)['Content-Range']))
      return calls.length === 1 ? new Response(null, { status: 308 }) : json({ id: 'big' })
    })
    const id = await new DriveClient('T', f as unknown as typeof fetch).upload({ name: 'big.pdf' }, big)
    expect(id).toBe('big')
    expect(calls).toEqual([`bytes 0-${8 * 1024 * 1024 - 1}/${big.size}`, `bytes ${8 * 1024 * 1024}-${big.size - 1}/${big.size}`])
  })

  it('raises DriveError with the status and ignores 404 on delete', async () => {
    const f = mockFetch((url) => (url.includes('/gone') ? json({}, 404) : json({ error: { message: 'kota' } }, 403)))
    const c = new DriveClient('T', f as unknown as typeof fetch)
    await expect(c.list('q')).rejects.toMatchObject({ status: 403, message: expect.stringContaining('kota') })
    await expect(c.list('q')).rejects.toBeInstanceOf(DriveError)
    await expect(c.remove('gone')).resolves.toBeUndefined()
  })

  it('downloads media as a blob', async () => {
    const f = mockFetch(() => new Response('bytes'))
    const b = await new DriveClient('T', f as unknown as typeof fetch).download('x')
    expect(await b.text()).toBe('bytes')
    expect(String(f.mock.calls[0][0])).toContain('alt=media')
  })
})
