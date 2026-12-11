/** Highlight palette: the colors are stored data; the labels give them a meaning. */
export interface HighlightColor {
  color: string
  name: string
  /** What the color stands for (shown in tooltips and the highlight list). */
  meaning: string
  label: string
}

export const HIGHLIGHT_COLORS: readonly HighlightColor[] = [
  { color: '#ffe066', name: 'Sarı', meaning: 'Önemli', label: 'Sarı: Önemli' },
  { color: '#8ce99a', name: 'Yeşil', meaning: 'Örnek / kanıt', label: 'Yeşil: Örnek / kanıt' },
  { color: '#74c0fc', name: 'Mavi', meaning: 'Tanım / kavram', label: 'Mavi: Tanım / kavram' },
  { color: '#faa2c1', name: 'Pembe', meaning: 'Soru / itiraz', label: 'Pembe: Soru / itiraz' },
  { color: '#ffa94d', name: 'Turuncu', meaning: 'Alıntılanacak', label: 'Turuncu: Alıntılanacak' },
]

export function colorMeaning(color: string): HighlightColor | undefined {
  return HIGHLIGHT_COLORS.find((c) => c.color.toLowerCase() === color.toLowerCase())
}
