import {
  FILES_FOLDER_NAME,
  APP_PROPERTY,
  ROOT_FOLDER_NAME,
} from './config'
import {
  FOLDER_MIME,
  buildMultipartBody,
  childrenQuery,
  folderQuery,
  needsResumable,
  type DriveFile,
  type UploadMeta,
} from './helpers'

/** Drive REST v3 over fetch. `fetchImpl` is injectable for tests. */
export class DriveError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'DriveError'
    this.status = status
  }
}

const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FILE_FIELDS = 'id,name,createdTime,size,appProperties'
const RESUMABLE_CHUNK = 8 * 1024 * 1024 // multiple of 256 KiB

type Fetch = typeof fetch

export class DriveClient {
  private readonly token: string
  private readonly f: Fetch

  constructor(token: string, fetchImpl: Fetch = (...a) => fetch(...a)) {
    this.token = token
    this.f = fetchImpl
  }

  private async req(url: string, init: RequestInit = {}): Promise<Response> {
    const res = await this.f(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${this.token}` } })
    if (!res.ok && res.status !== 308) {
      let msg = `Drive hatası (${res.status})`
      try {
        const j = (await res.clone().json()) as { error?: { message?: string } }
        if (j.error?.message) msg += `: ${j.error.message}`
      } catch {
        // not JSON
      }
      throw new DriveError(res.status, msg)
    }
    return res
  }

  private async json<T>(url: string, init?: RequestInit): Promise<T> {
    return (await (await this.req(url, init)).json()) as T
  }

  async list(q: string): Promise<DriveFile[]> {
    const out: DriveFile[] = []
    let pageToken: string | undefined
    do {
      const p = new URLSearchParams({ q, fields: `nextPageToken,files(${FILE_FIELDS})`, pageSize: '1000', spaces: 'drive' })
      if (pageToken) p.set('pageToken', pageToken)
      const r = await this.json<{ files: DriveFile[]; nextPageToken?: string }>(`${API}/files?${p}`)
      out.push(...r.files)
      pageToken = r.nextPageToken
    } while (pageToken)
    return out
  }

  private async createFolder(name: string, parentId?: string): Promise<string> {
    const body: Record<string, unknown> = { name, mimeType: FOLDER_MIME, appProperties: { app: APP_PROPERTY } }
    if (parentId) body.parents = [parentId]
    const r = await this.json<{ id: string }>(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return r.id
  }

  private async findOrCreateFolder(name: string, parentId?: string): Promise<string> {
    const found = await this.list(folderQuery(name, parentId))
    return found[0]?.id ?? this.createFolder(name, parentId)
  }

  /** Visible folder "Akademik Not Yedekleri" with its "dosyalar" subfolder. `cached` ids are verified cheaply by use. */
  async ensureFolders(): Promise<{ rootId: string; filesId: string }> {
    const rootId = await this.findOrCreateFolder(ROOT_FOLDER_NAME)
    const filesId = await this.findOrCreateFolder(FILES_FOLDER_NAME, rootId)
    return { rootId, filesId }
  }

  listChildren(parentId: string): Promise<DriveFile[]> {
    return this.list(childrenQuery(parentId))
  }

  async upload(meta: UploadMeta, blob: Blob, onProgress?: (sent: number, total: number) => void): Promise<string> {
    const withApp = { ...meta, appProperties: { app: APP_PROPERTY, ...meta.appProperties } }
    if (!needsResumable(blob.size)) {
      const boundary = `akn-${Math.random().toString(36).slice(2)}`
      const r = await this.json<{ id: string }>(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: buildMultipartBody(withApp, blob, boundary),
      })
      onProgress?.(blob.size, blob.size)
      return r.id
    }
    const start = await this.req(`${UPLOAD}/files?uploadType=resumable&fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': blob.type || 'application/octet-stream' },
      body: JSON.stringify(withApp),
    })
    const session = start.headers.get('Location')
    if (!session) throw new DriveError(0, 'Drive yükleme oturumu açılamadı.')
    let offset = 0
    for (;;) {
      const end = Math.min(offset + RESUMABLE_CHUNK, blob.size)
      // The session URL carries its own authorisation; no bearer header needed (and none is sent).
      const res = await this.f(session, {
        method: 'PUT',
        headers: { 'Content-Range': `bytes ${offset}-${end - 1}/${blob.size}` },
        body: blob.slice(offset, end),
      })
      if (res.status === 200 || res.status === 201) {
        onProgress?.(blob.size, blob.size)
        return ((await res.json()) as { id: string }).id
      }
      if (res.status !== 308) throw new DriveError(res.status, `Drive yükleme hatası (${res.status})`)
      offset = end
      onProgress?.(offset, blob.size)
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await this.req(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' })
    } catch (e) {
      if (e instanceof DriveError && e.status === 404) return
      throw e
    }
  }

  async download(id: string): Promise<Blob> {
    return (await this.req(`${API}/files/${encodeURIComponent(id)}?alt=media`)).blob()
  }
}
