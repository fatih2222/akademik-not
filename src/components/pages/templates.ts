import type { NoteKind } from '../../data'

/* Page templates: built-in ones plus the user's own (sub-pages of a top-level page named "Şablonlar"). */

type Node = { type: string; attrs?: Record<string, unknown>; content?: Node[]; text?: string }

export interface PageTemplate {
  id: string
  name: string
  description: string
  kind: NoteKind
  /** Title given to the page (may depend on the date). Empty = keep untitled. */
  title: (now: Date) => string
  doc: (now: Date) => Node
}

/** Title of the top-level page whose sub-pages are the user's own templates. */
export const TEMPLATES_PAGE_TITLE = 'Şablonlar'

export function isTemplatesPageTitle(title: string): boolean {
  return title.trim().toLocaleLowerCase('tr') === TEMPLATES_PAGE_TITLE.toLocaleLowerCase('tr')
}

const text = (t: string): Node => ({ type: 'text', text: t })
const p = (t = ''): Node => ({ type: 'paragraph', content: t ? [text(t)] : [] })
const h = (t: string, level = 2): Node => ({ type: 'heading', attrs: { level }, content: [text(t)] })
const bullets = (...items: string[]): Node => ({
  type: 'bulletList',
  content: items.map((i) => ({ type: 'listItem', content: [p(i)] })),
})
const tasks = (...items: string[]): Node => ({
  type: 'taskList',
  content: items.map((i) => ({ type: 'taskItem', attrs: { checked: false }, content: [p(i)] })),
})
const quote = (t = ''): Node => ({ type: 'blockquote', content: [p(t)] })
const doc = (...content: Node[]): Node => ({ type: 'doc', content })

const dayLabel = (d: Date) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })
const weekLabel = (d: Date) => {
  const monday = new Date(d)
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return monday.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })
}

export const BUILTIN_TEMPLATES: PageTemplate[] = [
  {
    id: 'book-summary',
    name: 'Kitap özeti',
    description: 'Ana fikir, bölümler, alıntılar, değerlendirme',
    kind: 'summary',
    title: () => '',
    doc: () =>
      doc(
        h('Künye'),
        bullets('Yazar: ', 'Yayınevi / yıl: ', 'Okuma tarihi: '),
        h('Ana fikir'),
        p(),
        h('Bölüm bölüm'),
        bullets('1. bölüm: ', '2. bölüm: '),
        h('Öne çıkan alıntılar'),
        quote(),
        h('Değerlendirme'),
        p(),
      ),
  },
  {
    id: 'lecture',
    name: 'Ders notu',
    description: 'Konu, kavramlar, notlar, sorular',
    kind: 'free',
    title: (now) => `Ders — ${dayLabel(now)}`,
    doc: () =>
      doc(
        h('Konu'),
        p(),
        h('Temel kavramlar'),
        bullets(''),
        h('Notlar'),
        p(),
        h('Sorular'),
        bullets(''),
        h('Yapılacaklar'),
        tasks('Okuma: ', 'Ödev: '),
      ),
  },
  {
    id: 'article-review',
    name: 'Makale değerlendirmesi',
    description: 'Araştırma sorusu, yöntem, bulgular, eleştiri',
    kind: 'summary',
    title: () => '',
    doc: () =>
      doc(
        h('Künye'),
        p(),
        h('Araştırma sorusu'),
        p(),
        h('Yöntem'),
        p(),
        h('Bulgular'),
        bullets(''),
        h('Güçlü yanlar'),
        bullets(''),
        h('Zayıf yanlar ve eleştiriler'),
        bullets(''),
        h('Benim çalışmama katkısı'),
        p(),
      ),
  },
  {
    id: 'weekly-reading',
    name: 'Haftalık okuma planı',
    description: 'Bu haftanın okumaları ve hedefleri',
    kind: 'free',
    title: (now) => `Okuma planı — ${weekLabel(now)} haftası`,
    doc: () =>
      doc(
        h('Bu haftanın hedefi'),
        p(),
        h('Okunacaklar'),
        tasks('', ''),
        h('Günlük'),
        bullets('Pazartesi: ', 'Salı: ', 'Çarşamba: ', 'Perşembe: ', 'Cuma: ', 'Hafta sonu: '),
        h('Haftanın değerlendirmesi'),
        p(),
      ),
  },
  {
    id: 'research-log',
    name: 'Araştırma günlüğü',
    description: 'Bugün ne yaptım, ne buldum, sırada ne var',
    kind: 'thought',
    title: (now) => `Araştırma günlüğü — ${dayLabel(now)}`,
    doc: () => doc(h('Bugün ne yaptım'), p(), h('Ne buldum / ne düşündüm'), p(), h('Takıldığım yerler'), p(), h('Sırada'), tasks('')),
  },
]

/** Plain text of an editor document (blocks separated by newlines), for search and empty checks. */
export function docToPlainText(node: unknown): string {
  const out: string[] = []
  const walk = (n: Node): void => {
    if (n.type === 'text') return
    const kids = n.content ?? []
    const isBlockContainer = kids.some((k) => k.type !== 'text' && k.type !== 'hardBreak' && k.type !== 'noteLink')
    if (isBlockContainer) {
      for (const k of kids) walk(k)
      return
    }
    const parts: string[] = []
    for (const k of kids) {
      if (k.type === 'text') parts.push(k.text ?? '')
      else if (k.type === 'hardBreak') parts.push('\n')
      else if (k.type === 'noteLink') parts.push(`[[${String(k.attrs?.label ?? '')}]]`)
    }
    if (n.type !== 'doc') out.push(parts.join(''))
  }
  if (node && typeof node === 'object') walk(node as Node)
  return out.join('\n')
}
