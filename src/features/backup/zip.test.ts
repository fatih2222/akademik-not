import { describe, expect, it } from 'vitest'
import { crc32, crc32Blob, openZip, ZipError, ZipWriter } from './zip'

const bytes = (len: number, seed = 7) => Uint8Array.from({ length: len }, (_, i) => (i * 31 + seed) % 256)
const enc = new TextEncoder()

async function bytesOf(b: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await b.arrayBuffer())
}

describe('crc32', () => {
  it('matches the reference value and is incremental', () => {
    expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926)
    const data = bytes(10_000)
    expect(crc32(data.subarray(5000), crc32(data.subarray(0, 5000)))).toBe(crc32(data))
    expect(crc32(new Uint8Array(0))).toBe(0)
  })
  it('crc32Blob equals crc32 over a multi-chunk blob', async () => {
    const data = bytes(2_500_000)
    expect(await crc32Blob(new Blob([data]))).toBe(crc32(data))
  })
})

describe('zip round trip', () => {
  it('stores text, binary (5 MB), empty and unicode-named entries', async () => {
    const big = bytes(5 * 1024 * 1024, 13)
    const w = new ZipWriter(new Date(2024, 4, 17, 13, 45, 12))
    await w.addText('manifest.json', '{"a":"çalışma ğüşiöç İ"}')
    await w.addBlob('files/pdf/büyük-dosya.pdf', new Blob([big], { type: 'application/pdf' }))
    await w.addBytes('boş.txt', new Uint8Array(0))
    await w.addText('data/日本語 ünï.json', '[]')
    const zip = w.finish()

    const r = await openZip(zip)
    expect([...r.entries.keys()].sort()).toEqual(['boş.txt', 'data/日本語 ünï.json', 'files/pdf/büyük-dosya.pdf', 'manifest.json'].sort())
    expect(await r.text('manifest.json')).toBe('{"a":"çalışma ğüşiöç İ"}')
    expect(await r.text('boş.txt')).toBe('')
    expect(await r.text('data/日本語 ünï.json')).toBe('[]')
    const slice = await r.blob('files/pdf/büyük-dosya.pdf', 'application/pdf')
    expect(slice.size).toBe(big.length)
    expect(slice.type).toBe('application/pdf')
    expect((await bytesOf(slice)).every((v, i) => v === big[i])).toBe(true)
    await r.verify('files/pdf/büyük-dosya.pdf')
    expect(r.entries.get('files/pdf/büyük-dosya.pdf')!.crc).toBe(crc32(big))
  })

  it('rejects duplicate names and missing entries', async () => {
    const w = new ZipWriter()
    await w.addText('a.txt', 'x')
    await expect(w.addText('a.txt', 'y')).rejects.toThrow(ZipError)
    const r = await openZip(w.finish())
    await expect(r.text('nope.txt')).rejects.toThrow(/nope/)
  })

  it('refuses entries that would exceed the 4 GB limit', async () => {
    const w = new ZipWriter()
    const huge = { size: 0xffffffff + 1 } as unknown as Blob
    await expect(w.addBlob('x.bin', huge)).rejects.toThrow(/4 GB/)
  })
})

describe('corrupt archives', () => {
  async function sample() {
    const w = new ZipWriter()
    await w.addText('data.json', JSON.stringify({ hello: 'dünya' }))
    await w.addBlob('file.bin', new Blob([bytes(50_000)]))
    return bytesOf(w.finish())
  }

  it('rejects garbage, tiny and truncated files', async () => {
    await expect(openZip(new Blob([enc.encode('hello')]))).rejects.toThrow(ZipError)
    await expect(openZip(new Blob([bytes(5000)]))).rejects.toThrow(ZipError)
    const ok = await sample()
    await expect(openZip(new Blob([ok.subarray(0, ok.length - 10)]))).rejects.toThrow(ZipError)
    await expect(openZip(new Blob([ok.subarray(0, 100)]))).rejects.toThrow(ZipError)
  })

  it('detects a flipped byte in text (CRC) and in binary files (verify)', async () => {
    const ok = await sample()
    const r0 = await openZip(new Blob([ok]))
    const textEntry = r0.entries.get('data.json')!
    const fileEntry = r0.entries.get('file.bin')!

    const badText = ok.slice()
    badText[textEntry.offset + 30 + 'data.json'.length + 3] ^= 0xff
    const r1 = await openZip(new Blob([badText]))
    await expect(r1.text('data.json')).rejects.toThrow(/CRC/)

    const badFile = ok.slice()
    badFile[fileEntry.offset + 30 + 'file.bin'.length + 20_000] ^= 0x01
    const r2 = await openZip(new Blob([badFile]))
    await expect(r2.verify('file.bin')).rejects.toThrow(/CRC/)
    await r2.verify('data.json').catch(() => undefined)
  })
})
