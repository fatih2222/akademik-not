/** True for "device storage is full" errors from IndexedDB/Dexie or localStorage. */
export function isQuotaError(e: unknown): boolean {
  for (let cur: unknown = e, depth = 0; cur && depth < 4; depth++) {
    const name = (cur as { name?: unknown }).name
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return true
    cur = (cur as { inner?: unknown; cause?: unknown }).inner ?? (cur as { cause?: unknown }).cause
  }
  return false
}

export const STORAGE_FULL_MESSAGE =
  'Cihazda yer kalmadı, değişiklikler kaydedilemiyor. Biraz yer açın (ör. Çöp Kutusu’nu boşaltın, büyük PDF’leri silin) ve önce bir yedek alın.'
