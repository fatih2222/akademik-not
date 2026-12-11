/**
 * Minimal in-house ZIP implementation (no dependencies).
 *
 * Writer: "stored" entries only (no compression - PDFs are already compressed, JSON is small
 * compared to them). Entries are appended as Blob parts, so file data is never copied into JS memory
 * (the CRC pass reads a file in 1 MiB chunks and the Blob itself becomes a part of the archive).
 * Reader: parses the central directory through Blob.slice(); entry data is returned as a Blob slice
 * (no copy) or read as text. Entries compressed with "deflate" (e.g. a ZIP re-packed by a desktop tool)
 * are supported for text reads when DecompressionStream exists.
 *
 * Limits: no ZIP64. Archives (or single entries) above 4 GB - 1 or with more than 65535 entries fail
 * with a clear error instead of producing a corrupt file.
 */

export class ZipError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ZipError'
  }
}

export const ZIP_MAX_SIZE = 0xffffffff
const MAX_ENTRIES = 0xffff
const CHUNK = 1024 * 1024

const SIG_LOCAL = 0x04034b50
const SIG_CENTRAL = 0x02014b50
const SIG_EOCD = 0x06054b50

/* ---------------------------------- CRC32 --------------------------------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

/** Incremental CRC-32 (IEEE). Pass the previous return value to continue over the next chunk. */
export function crc32(bytes: Uint8Array, previous = 0): number {
  let c = (previous ^ 0xffffffff) >>> 0
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** CRC-32 of a Blob read in 1 MiB slices (bounded memory). */
export async function crc32Blob(blob: Blob, onChunk?: (bytesDone: number) => void): Promise<number> {
  let crc = 0
  for (let pos = 0; pos < blob.size; pos += CHUNK) {
    const buf = await blob.slice(pos, Math.min(pos + CHUNK, blob.size)).arrayBuffer()
    crc = crc32(new Uint8Array(buf), crc)
    onChunk?.(Math.min(pos + CHUNK, blob.size))
  }
  return crc
}

/* ---------------------------------- writer -------------------------------- */

interface CentralEntry {
  nameBytes: Uint8Array
  crc: number
  size: number
  offset: number
  dosTime: number
  dosDate: number
}

function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.min(Math.max(d.getFullYear(), 1980), 2107)
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  }
}

const encoder = new TextEncoder()

export class ZipWriter {
  private readonly parts: BlobPart[] = []
  private readonly entries: CentralEntry[] = []
  private readonly names = new Set<string>()
  private offset = 0
  private readonly time: { time: number; date: number }

  constructor(now: Date = new Date()) {
    this.time = dosDateTime(now)
  }

  /** Bytes written so far (without the central directory). */
  get size(): number {
    return this.offset
  }

  has(name: string): boolean {
    return this.names.has(name)
  }

  async addBytes(name: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
    this.begin(name, data.length)
    this.push(name, crc32(data), data.length, data)
  }

  addText(name: string, text: string): Promise<void> {
    return this.addBytes(name, encoder.encode(text))
  }

  /** Appends a Blob without copying it; its CRC is computed in chunks first. */
  async addBlob(name: string, blob: Blob, onChunk?: (bytesDone: number) => void): Promise<void> {
    this.begin(name, blob.size)
    const crc = await crc32Blob(blob, onChunk)
    this.push(name, crc, blob.size, blob)
  }

  private begin(name: string, size: number) {
    if (this.names.has(name)) throw new ZipError(`Yinelenen dosya adı: ${name}`)
    if (size > ZIP_MAX_SIZE || this.offset + size > ZIP_MAX_SIZE - 1024 * 1024)
      throw new ZipError('Yedek 4 GB sınırını aşıyor. PDF dosyalarını dahil etmeden yedek alın veya kitaplığı bölün.')
    if (this.entries.length >= MAX_ENTRIES) throw new ZipError('Yedekte çok fazla dosya var (en fazla 65535).')
  }

  private push(name: string, crc: number, size: number, data: BlobPart) {
    const nameBytes = encoder.encode(name)
    const header = new Uint8Array(30 + nameBytes.length)
    const v = new DataView(header.buffer)
    v.setUint32(0, SIG_LOCAL, true)
    v.setUint16(4, 20, true) // version needed
    v.setUint16(6, 0x0800, true) // flags: UTF-8 names
    v.setUint16(8, 0, true) // method: stored
    v.setUint16(10, this.time.time, true)
    v.setUint16(12, this.time.date, true)
    v.setUint32(14, crc, true)
    v.setUint32(18, size, true)
    v.setUint32(22, size, true)
    v.setUint16(26, nameBytes.length, true)
    v.setUint16(28, 0, true)
    header.set(nameBytes, 30)
    this.entries.push({ nameBytes, crc, size, offset: this.offset, dosTime: this.time.time, dosDate: this.time.date })
    this.names.add(name)
    this.parts.push(header, data)
    this.offset += header.length + size
  }

  /** Appends the central directory and returns the finished archive. */
  finish(type = 'application/zip'): Blob {
    const cdOffset = this.offset
    let cdSize = 0
    const cd: Uint8Array<ArrayBuffer>[] = []
    for (const e of this.entries) {
      const rec = new Uint8Array(46 + e.nameBytes.length)
      const v = new DataView(rec.buffer)
      v.setUint32(0, SIG_CENTRAL, true)
      v.setUint16(4, 20, true) // version made by
      v.setUint16(6, 20, true) // version needed
      v.setUint16(8, 0x0800, true)
      v.setUint16(10, 0, true)
      v.setUint16(12, e.dosTime, true)
      v.setUint16(14, e.dosDate, true)
      v.setUint32(16, e.crc, true)
      v.setUint32(20, e.size, true)
      v.setUint32(24, e.size, true)
      v.setUint16(28, e.nameBytes.length, true)
      // extra, comment, disk, internal attrs, external attrs = 0
      v.setUint32(42, e.offset, true)
      rec.set(e.nameBytes, 46)
      cd.push(rec)
      cdSize += rec.length
    }
    if (cdOffset + cdSize + 22 > ZIP_MAX_SIZE) throw new ZipError('Yedek 4 GB sınırını aşıyor.')
    const eocd = new Uint8Array(22)
    const v = new DataView(eocd.buffer)
    v.setUint32(0, SIG_EOCD, true)
    v.setUint16(8, this.entries.length, true)
    v.setUint16(10, this.entries.length, true)
    v.setUint32(12, cdSize, true)
    v.setUint32(16, cdOffset, true)
    const all: BlobPart[] = [...this.parts, ...cd, eocd]
    return new Blob(all, { type })
  }
}

/* ---------------------------------- reader -------------------------------- */

export interface ZipEntry {
  name: string
  /** 0 = stored, 8 = deflate. */
  method: number
  crc: number
  compressedSize: number
  size: number
  /** Offset of the local header. */
  offset: number
}

const decoder = new TextDecoder('utf-8')

export class ZipReader {
  private readonly source: Blob
  readonly entries: Map<string, ZipEntry>
  private readonly cdOffset: number

  constructor(source: Blob, entries: Map<string, ZipEntry>, cdOffset: number) {
    this.source = source
    this.entries = entries
    this.cdOffset = cdOffset
  }

  has(name: string): boolean {
    return this.entries.has(name)
  }

  private entry(name: string): ZipEntry {
    const e = this.entries.get(name)
    if (!e) throw new ZipError(`Yedekte "${name}" dosyası yok.`)
    return e
  }

  private async dataRange(e: ZipEntry): Promise<{ start: number; end: number }> {
    const head = new DataView(await this.source.slice(e.offset, e.offset + 30).arrayBuffer())
    if (head.byteLength < 30 || head.getUint32(0, true) !== SIG_LOCAL) throw new ZipError(`"${e.name}" için dosya başlığı bozuk.`)
    const start = e.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true)
    const end = start + e.compressedSize
    if (end > this.cdOffset) throw new ZipError(`"${e.name}" dosyası eksik veya bozuk (arşiv kesilmiş olabilir).`)
    return { start, end }
  }

  /** Stored entries: a Blob slice that references the original data (no copy). */
  async blob(name: string, type = ''): Promise<Blob> {
    const e = this.entry(name)
    if (e.method !== 0) throw new ZipError(`"${name}" sıkıştırılmış; yalnızca sıkıştırılmamış dosyalar desteklenir.`)
    const { start, end } = await this.dataRange(e)
    return this.source.slice(start, end, type)
  }

  /** Reads and decodes an entry as UTF-8 text; the CRC-32 and size are always verified. */
  async text(name: string): Promise<string> {
    const e = this.entry(name)
    const { start, end } = await this.dataRange(e)
    let bytes = new Uint8Array(await this.source.slice(start, end).arrayBuffer())
    if (e.method === 8) bytes = await inflateRaw(bytes, name)
    else if (e.method !== 0) throw new ZipError(`"${name}" desteklenmeyen sıkıştırma yöntemiyle kaydedilmiş.`)
    if (bytes.length !== e.size) throw new ZipError(`"${name}" boyutu beklenenle uyuşmuyor (bozuk dosya).`)
    if (crc32(bytes) !== e.crc) throw new ZipError(`"${name}" doğrulanamadı (CRC hatası; dosya bozulmuş).`)
    return decoder.decode(bytes)
  }

  /** Streams a stored entry through CRC-32 in 1 MiB chunks (bounded memory) and throws on mismatch. */
  async verify(name: string): Promise<void> {
    const e = this.entry(name)
    if (e.method !== 0) throw new ZipError(`"${name}" sıkıştırılmış; yalnızca sıkıştırılmamış dosyalar desteklenir.`)
    const { start, end } = await this.dataRange(e)
    if (end - start !== e.size) throw new ZipError(`"${name}" boyutu beklenenle uyuşmuyor (bozuk dosya).`)
    const crc = await crc32Blob(this.source.slice(start, end))
    if (crc !== e.crc) throw new ZipError(`"${name}" doğrulanamadı (CRC hatası; dosya bozulmuş).`)
  }
}

async function inflateRaw(bytes: Uint8Array<ArrayBuffer>, name: string): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === 'undefined')
    throw new ZipError(`"${name}" sıkıştırılmış ve bu tarayıcı açamıyor. Yedeği uygulamayla yeniden oluşturun.`)
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  } catch {
    throw new ZipError(`"${name}" açılamadı (bozuk sıkıştırma).`)
  }
}

/** Parses the central directory. Throws ZipError for anything that is not a (readable) ZIP. */
export async function openZip(source: Blob): Promise<ZipReader> {
  if (source.size < 22) throw new ZipError('Dosya bir ZIP arşivi değil (çok küçük).')
  const tailLen = Math.min(source.size, 22 + 0xffff)
  const tailStart = source.size - tailLen
  const tail = new Uint8Array(await source.slice(tailStart).arrayBuffer())
  const tv = new DataView(tail.buffer)
  let eocd = -1
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tv.getUint32(i, true) === SIG_EOCD && i + 22 + tv.getUint16(i + 20, true) === tail.length) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new ZipError('ZIP dizini bulunamadı (dosya eksik indirilmiş veya bozuk).')
  const total = tv.getUint16(eocd + 10, true)
  const cdSize = tv.getUint32(eocd + 12, true)
  const cdOffset = tv.getUint32(eocd + 16, true)
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff)
    throw new ZipError('ZIP64 arşivler desteklenmiyor.')
  if (cdOffset + cdSize > source.size) throw new ZipError('ZIP dizini dosya sınırlarını aşıyor (bozuk).')
  const cd = new Uint8Array(await source.slice(cdOffset, cdOffset + cdSize).arrayBuffer())
  const v = new DataView(cd.buffer)
  const entries = new Map<string, ZipEntry>()
  let p = 0
  for (let i = 0; i < total; i++) {
    if (p + 46 > cd.length || v.getUint32(p, true) !== SIG_CENTRAL) throw new ZipError('ZIP dizini bozuk.')
    const flags = v.getUint16(p + 8, true)
    const method = v.getUint16(p + 10, true)
    const crc = v.getUint32(p + 16, true)
    const compressedSize = v.getUint32(p + 20, true)
    const size = v.getUint32(p + 24, true)
    const nlen = v.getUint16(p + 28, true)
    const elen = v.getUint16(p + 30, true)
    const clen = v.getUint16(p + 32, true)
    const offset = v.getUint32(p + 42, true)
    if (p + 46 + nlen > cd.length) throw new ZipError('ZIP dizini bozuk.')
    if (flags & 1) throw new ZipError('Şifreli ZIP arşivler desteklenmiyor.')
    const name = decoder.decode(cd.subarray(p + 46, p + 46 + nlen))
    p += 46 + nlen + elen + clen
    if (name.endsWith('/')) continue
    if (compressedSize === 0xffffffff || size === 0xffffffff || offset === 0xffffffff) throw new ZipError('ZIP64 arşivler desteklenmiyor.')
    if (offset + 30 > cdOffset) throw new ZipError('ZIP dizini bozuk (geçersiz dosya konumu).')
    entries.set(name, { name, method, crc, compressedSize, size, offset })
  }
  return new ZipReader(source, entries, cdOffset)
}
