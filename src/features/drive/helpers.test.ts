import { describe, expect, it } from 'vitest'
import {
  backupsToDelete,
  binaryProps,
  buildMultipartBody,
  childrenQuery,
  driveBackupName,
  findBinary,
  folderQuery,
  formatAgo,
  missingBinaries,
  sortBackups,
  staleCovers,
  needsResumable,
  type DriveFile,
} from './helpers'
import { shouldOfferDrive } from './useDriveBackupNudge'

const bk = (day: number, extra = ''): DriveFile => ({ id: `id${day}${extra}`, name: `akademik-not-2026-01-${String(day).padStart(2, '0')}-1000${extra}.zip`.replace(`1000${extra}`, '1000') })

describe('naming', () => {
  it('builds a local-time backup name', () => {
    expect(driveBackupName(new Date(2026, 11, 5, 9, 7))).toBe('akademik-not-2026-12-05-0907.zip')
  })
})

describe('retention', () => {
  it('keeps the newest 10 and only deletes files with our naming', () => {
    const files = Array.from({ length: 13 }, (_, i) => bk(i + 1))
    files.push({ id: 'foreign', name: 'tatil-fotolari.zip' })
    const del = backupsToDelete(files, 10)
    expect(del.map((f) => f.id)).toEqual(['id3', 'id2', 'id1'])
  })
  it('deletes nothing when under the limit', () => {
    expect(backupsToDelete([bk(1), bk(2)])).toEqual([])
  })
  it('sorts newest first', () => {
    expect(sortBackups([bk(1), bk(3), bk(2)]).map((f) => f.id)).toEqual(['id3', 'id2', 'id1'])
  })
})

describe('binaries', () => {
  const existing: DriveFile[] = [
    { id: 'a', name: 'pdf-p1', appProperties: { kind: 'pdf', id: 'p1' } },
    { id: 'b', name: 'kapak-s1', appProperties: { kind: 'cover', id: 's1', v: '5' } },
  ]
  it('finds what is missing', () => {
    const wanted = [
      { kind: 'pdf' as const, id: 'p1' },
      { kind: 'pdf' as const, id: 'p2' },
      { kind: 'cover' as const, id: 's1', version: 5 },
      { kind: 'cover' as const, id: 's2', version: 1 },
    ]
    expect(missingBinaries(wanted, existing).map((w) => w.id)).toEqual(['p2', 's2'])
  })
  it('re-uploads a changed cover and flags the old one as stale', () => {
    const wanted = [{ kind: 'cover' as const, id: 's1', version: 9 }]
    expect(missingBinaries(wanted, existing)).toHaveLength(1)
    expect(staleCovers(wanted, existing).map((f) => f.id)).toEqual(['b'])
  })
  it('finds a binary for restore, preferring the exact cover version', () => {
    const more = [...existing, { id: 'c', name: 'kapak-s1', appProperties: { kind: 'cover', id: 's1', v: '7' } }]
    expect(findBinary(more, 'cover', 's1', 7)?.id).toBe('c')
    expect(findBinary(more, 'pdf', 'p1')?.id).toBe('a')
    expect(findBinary(more, 'pdf', 'zzz')).toBeUndefined()
  })
  it('builds app properties', () => {
    expect(binaryProps({ kind: 'cover', id: 's', version: 3 })).toEqual({ app: 'akademik-not', kind: 'cover', id: 's', v: '3' })
  })
})

describe('request builders', () => {
  it('escapes quotes in queries', () => {
    expect(folderQuery("O'Brien", 'p')).toContain("name='O\\'Brien'")
    expect(childrenQuery('abc')).toContain("'abc' in parents")
  })
  it('chooses resumable above 5 MB', () => {
    expect(needsResumable(5 * 1024 * 1024)).toBe(false)
    expect(needsResumable(5 * 1024 * 1024 + 1)).toBe(true)
  })
  it('wraps metadata and bytes in a multipart body', async () => {
    const body = await buildMultipartBody({ name: 'x.zip' }, new Blob(['DATA'], { type: 'application/zip' }), 'B').text()
    expect(body).toContain('{"name":"x.zip"}')
    expect(body).toContain('Content-Type: application/zip\r\n\r\nDATA\r\n--B--')
  })
})

describe('time & nudge', () => {
  it('formats ages', () => {
    const now = 10_000_000_000
    expect(formatAgo(now - 30_000, now)).toBe('az önce')
    expect(formatAgo(now - 5 * 60_000, now)).toBe('5 dk önce')
    expect(formatAgo(now - 3 * 3_600_000, now)).toBe('3 sa önce')
    expect(formatAgo(now - 49 * 3_600_000, now)).toBe('2 gün önce')
  })
  it('offers Drive only when connected, dirty and stale', () => {
    const now = 1e12
    const day = 86_400_000
    expect(shouldOfferDrive(true, true, now - 2 * day, now)).toBe(true)
    expect(shouldOfferDrive(true, true, null, now)).toBe(true)
    expect(shouldOfferDrive(true, true, now - 1000, now)).toBe(false)
    expect(shouldOfferDrive(true, false, null, now)).toBe(false)
    expect(shouldOfferDrive(false, true, null, now)).toBe(false)
  })
})
