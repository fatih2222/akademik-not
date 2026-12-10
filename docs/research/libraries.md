# Kütüphane Araştırması: PDF, Editör, Arama, PWA, Yerel Veritabanı

Tarih bağlamı: 2026-12. Sürümler npm paket meta verisinden (jsDelivr `package.json` ayna
üzerinden) doğrulandı. npm sayfası ve bazı GitHub/docs sayfaları 403/404 döndürdüğü için
bu notların bir kısmı resmi kaynaktan doğrulanamadı; bunlar **[doğrulanmadı]** ile işaretli.
Kurulumdan önce `npm view <paket> version` ile tekrar kontrol edin.

## Sürüm özeti (doğrulanan)

| Paket | Son sürüm | Lisans | Kaynak |
|---|---|---|---|
| pdfjs-dist | 6.5.438 | Apache-2.0 | https://cdn.jsdelivr.net/npm/pdfjs-dist/package.json |
| react-pdf | 11.x (docs) | MIT | https://github.com/wojtekmaj/react-pdf |
| @tiptap/react | 3.35.2 | MIT | https://cdn.jsdelivr.net/npm/@tiptap/react/package.json |
| @tiptap/starter-kit | 3.35.2 | MIT | https://cdn.jsdelivr.net/npm/@tiptap/starter-kit/package.json |
| dexie | 4.4.7 | Apache-2.0 | https://cdn.jsdelivr.net/npm/dexie/package.json |
| dexie-react-hooks | 4.4.0 (peer: dexie >=4.2.0-alpha.1 <5) | Apache-2.0 | https://cdn.jsdelivr.net/npm/dexie-react-hooks/package.json |
| vite-plugin-pwa | 2.0.0 (peer vite ^3..^8) | MIT | https://cdn.jsdelivr.net/npm/vite-plugin-pwa/package.json |
| minisearch | 7.2.0 | MIT | https://cdn.jsdelivr.net/npm/minisearch/package.json |
| @orama/orama | 3.1.18 | Apache-2.0 | https://cdn.jsdelivr.net/npm/@orama/orama/package.json |
| flexsearch | 0.8.212 | Apache-2.0 | https://cdn.jsdelivr.net/npm/flexsearch/package.json |

Not: `vite-plugin-pwa` 2.0.0 ve `pdfjs-dist` 6.x major sürümleri bu projeden önceki
dokümanlardaki 0.x/1.x/5.x örneklerinden farklıdır; API değişikliklerini kendi
sürümünüzün CHANGELOG'undan kontrol edin.

---

## 1. pdfjs-dist (PDF görüntüleyici)

**Kurulum**
```bash
npm install pdfjs-dist
```

**Worker kurulumu (Vite + React + TS)**
Worker dosyası paketin `build/` klasöründedir. Vite'ta `?url` ile asset URL'si alın
(en güvenli yol; dosya build'e kopyalanır):

```ts
// src/lib/pdf.ts
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export { pdfjs };
```

Alternatif (`new URL`, Vite'ın worker'ı bundle etmesini sağlar):
```ts
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();
```
react-pdf dokümanı da bu `new URL(...)` yaklaşımını önerir (kaynak: react-pdf README).

**Sayfa render (canvas + text layer)** [API adları pdf.js 4.x/5.x dokümantasyonuna
dayanır; 6.x için doğrulanmadı]
```ts
const doc = await pdfjs.getDocument({ url: pdfUrl }).promise;
const page = await doc.getPage(pageNumber);
const viewport = page.getViewport({ scale });

canvas.width = Math.floor(viewport.width * dpr);   // dpr = window.devicePixelRatio
canvas.height = Math.floor(viewport.height * dpr);
canvas.style.width = `${viewport.width}px`;
canvas.style.height = `${viewport.height}px`;

const ctx = canvas.getContext('2d')!;
const renderTask = page.render({
  canvasContext: ctx,
  viewport,
  transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
});
await renderTask.promise;

// Text layer: TextLayer sınıfı (pdf.js 4.x+ sürümlerinde mevcut)
const textContent = await page.getTextContent();
const textLayer = new pdfjs.TextLayer({
  textContentSource: textContent,
  container: textLayerDiv,   // position:absolute, aynı boyutta div
  viewport,
});
await textLayer.render();
```
Text layer CSS'i: pdf.js `pdf_viewer.css` içindeki `.textLayer` kurallarını kopyalayın
veya react-pdf kullanıyorsanız `react-pdf/dist/Page/TextLayer.css` import edin.

**Seçim dikdörtgenleri -> sayfa koordinatları (highlight için)**
Seçimi DOM'dan alıp, sayfa container'ına göre normalize edin, sonra ölçekten bağımsız
saklayın (scale 1 birimi veya 0..1 oranı):
```ts
function selectionToPageRects(pageEl: HTMLElement, viewport: PageViewport) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return [];
  const pageBox = pageEl.getBoundingClientRect();
  const rects: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const r of Array.from(sel.getRangeAt(0).getClientRects())) {
    // Ekran (px) -> sayfa-yerel px (ölçekli)
    const x = r.left - pageBox.left;
    const y = r.top - pageBox.top;
    // Ölçeksiz (scale=1) birime normalize: viewport.scale'e böl
    rects.push({
      x: x / viewport.scale,
      y: y / viewport.scale,
      w: r.width / viewport.scale,
      h: r.height / viewport.scale,
    });
  }
  return rects;
}
// Yeniden çizimde: x*scale, y*scale, ... (veya viewport.convertToViewportRectangle)
```
Öneri: kalıcı veriyi PDF kullanıcı uzayında (`viewport.convertToPdfPoint`, y ekseni
aşağıdan yukarı) veya scale-1 px olarak saklayın; zoom değişiminde yeniden hesaplamayın.

**Sayfa metni çıkarma (arama için)**
```ts
for (let i = 1; i <= doc.numPages; i++) {
  const page = await doc.getPage(i);
  const tc = await page.getTextContent();
  const text = tc.items.map((it: any) => ('str' in it ? it.str : '')).join(' ');
  page.cleanup(); // render/önbellek belleğini bırak
  // -> IndexedDB'ye (pageNo, text) olarak yaz
}
```

**Bellek / temizlik**
- Yalnızca görünür ve yakın sayfaları render edin (IntersectionObserver + ±1..2 sayfa tampon).
- Sayfa uzaklaşınca `page.cleanup()` çağırın; canvas'ı `width=0` yaparak bellek serbest bırakın.
- Belge kapanınca `await doc.destroy()` ve `loadingTask.destroy()`; aksi halde worker/bellek sızar.
- Devam eden `renderTask.cancel()` ile yeni render'dan önce önceki işi iptal edin
  (aksi halde "RenderingCancelledException" ve üst üste çizim).

**Pitfall'lar**
- Worker ve ana kütüphane **aynı sürüm** olmalı; farklıysa "API version mismatch" hatası.
  Worker'ı `pdfjs-dist` ile aynı paketten alın (CDN kullanmayın).
- `?url` import'u TS'de tip tanımı ister: `src/vite-env.d.ts` içinde `vite/client` referansı
  zaten bunu sağlar.
- Yüksek DPI ekranda bulanıklık: canvas'ı `dpr` ile büyütüp CSS ile küçültün.
- Metin katmanı yanlış hizalanırsa: text layer container'ının canvas ile birebir aynı
  viewport kullandığından emin olun (aynı `scale`).

**react-pdf (wojtekmaj) ile karşılaştırma**
- react-pdf, pdfjs-dist üstüne `<Document>`/`<Page>` bileşenleri sarar; text layer ve
  annotation layer hazır gelir. Dokümantasyon: https://github.com/wojtekmaj/react-pdf
  (sürüm 11.x; React 19+ ve Node 22.13+ gerektirir.)
- Kurulum: `npm install react-pdf` (pdfjs-dist'i peer/dependency olarak getirir).
- Worker: `pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();`
  worker sürümü react-pdf'in kullandığı `pdfjs-dist` sürümüyle birebir aynı olmalı.
- Highlight: `customTextRenderer` ile metin işaretleme mümkün, ancak "en iyi çaba"
  (best-effort) olarak belgelenmiş; overlay/koordinat API'si yok. Sanitizasyon size kalır.
- Yorum: Yüksek vurgulama (highlight) ağırlıklı bir görüntüleyicide pdfjs-dist'i doğrudan
  kullanmak, seçim koordinatlarını ve overlay katmanını tam kontrol etmenizi sağlar.
  react-pdf hızlı başlangıç için uygundur ama vurgu kalitesi için sınırlıdır.

Kaynaklar:
- https://www.npmjs.com/package/pdfjs-dist (403 döndü; sürüm jsDelivr'den doğrulandı)
- https://cdn.jsdelivr.net/npm/pdfjs-dist/package.json
- https://github.com/wojtekmaj/react-pdf
- https://github.com/mozilla/pdf.js (API ve örnek viewer kaynağı; wiki SSS sayfası worker
  API'sini kapsamıyor)

---

## 2. TipTap (React)

**Paketler (TipTap v3, 3.35.2)**
```bash
npm install @tiptap/react @tiptap/pm @tiptap/starter-kit
npm install @tiptap/extension-placeholder @tiptap/extension-highlight \
  @tiptap/extension-underline @tiptap/extension-text-align @tiptap/extension-table \
  @tiptap/extension-table-row @tiptap/extension-table-cell @tiptap/extension-table-header \
  @tiptap/extension-task-list @tiptap/extension-task-item @tiptap/extension-link
```
Not: StarterKit v3 içinde `Link` ve `Underline` gibi bazı eklentiler **zaten dahildir**
[doğrulanmadı]; ayrıca eklerken çift kayıt uyarısı görürseniz StarterKit'ten devre dışı
bırakın: `StarterKit.configure({ link: false, underline: false })`. Kurmadan önce
StarterKit dokümanını kontrol edin.

**useEditor (SSR/ilk render uyarısı için)**
Vite SPA'da SSR yoktur, ama `immediatelyRender` açıkça `false` verilmesi hem uyarıyı hem
olası hydration/erken render sorunlarını önler. Resmi kurulum sayfası da bu değeri
örnekte gösterir.

```tsx
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';

export function NoteEditor({ initialJSON, onChange }: {
  initialJSON: object | null;
  onChange: (json: object, text: string) => void;
}) {
  const editor = useEditor({
    extensions: [StarterKit, Placeholder.configure({ placeholder: 'Notunuzu yazın…' })],
    content: initialJSON ?? '',
    immediatelyRender: false,   // SSR/uyarı önlemi
    shouldRerenderOnTransaction: false, // performans: her tuş vuruşunda React yeniden çizmez
    onUpdate: ({ editor }) => onChange(editor.getJSON(), editor.getText()),
  });

  if (!editor) return null;
  return <EditorContent editor={editor} />;
}
```

**JSON ve düz metin**
- `editor.getJSON()` -> ProseMirror doküman JSON'u (saklama için önerilen format).
- `editor.getText()` -> düz metin (arama indeksi için). Blok ayırıcı varsayılan olarak
  satır sonu; gerekirse `editor.getText({ blockSeparator: '\n' })`.
- `editor.getHTML()` -> yalnızca dışa aktarım için.
[getText seçenekleri TipTap dokümanına göre; tam imza doğrulanmadı]

**Controlled value pitfall: dış prop değişince imleç zıplaması**
Yanlış yaklaşım: her render'da `editor.commands.setContent(prop)` çağırmak; imleç başa
gider ve geri-al geçmişi bozulur.

Doğru yaklaşım: sadece gerçekten farklı bir not yüklendiğinde (note id değiştiğinde)
içeriği set edin ve `emitUpdate: false` kullanın:
```tsx
useEffect(() => {
  if (!editor) return;
  const current = JSON.stringify(editor.getJSON());
  const next = JSON.stringify(noteJSON ?? '');
  if (current !== next) {
    editor.commands.setContent(noteJSON ?? '', { emitUpdate: false });
  }
}, [editor, noteId]); // noteJSON yerine noteId'ye bağlayın: yazarken döngüye girmez
```
Kural: prop değişimini "not kimliği değişti" olayına bağlayın, her tuşta değil.
`onUpdate` içinde dışarı yazdığınız değer aynı editöre geri set edilmemeli.

**Lisans**
- Çekirdek (`@tiptap/core`, `react`, `starter-kit` ve açık kaynak eklentiler): MIT.
- Pro eklentiler (ör. yorum/AI/bazı gelişmiş UI eklentileri): ticari lisans/abonelik
  gerektirir ve ayrı paket kapsamındadır. Kullanmadan önce https://tiptap.dev/pricing ve
  eklenti sayfalarındaki lisans rozetini kontrol edin [doğrulanmadı: sayfa 404 döndü].
- Bu proje için yalnızca MIT eklentileri kullanmak ve Pro paketlerini eklememek güvenlidir.

**Pitfall'lar**
- `@tiptap/pm` peer bağımlılığını ayrıca kurmayı unutmayın (ProseMirror).
- Eklentileri ayrı ayrı sürümleyin: tüm `@tiptap/*` paketlerinin **aynı** sürümde olması
  gerekir; karışık sürüm "multiple prosemirror instances" hatası verir.
- v2 -> v3 geçişinde bazı API adları değişti (ör. `useEditor` seçenekleri ve StarterKit
  varsayılanları). Eski kod örnekleri için dikkat.

Kaynaklar:
- https://tiptap.dev/docs/editor/getting-started/install/react
- https://cdn.jsdelivr.net/npm/@tiptap/react/package.json
- https://github.com/ueberdosis/tiptap (lisans) [README 404; doğrulanmadı]

---

## 3. Arama: MiniSearch vs FlexSearch vs Orama (~10k belge, tarayıcı, Türkçe)

**Karşılaştırma (özet)**

| Özellik | MiniSearch 7.2.0 (MIT) | FlexSearch 0.8.212 (Apache-2.0) | Orama 3.1.18 (Apache-2.0) |
|---|---|---|---|
| Kurulum | `npm i minisearch` | `npm i flexsearch` | `npm i @orama/orama` |
| Ekleme/silme | `add`, `remove`, `discard`, `replace` | `add`, `remove`, `update` | `insert`, `remove` |
| Prefix | `prefix: true` | `tokenize: 'forward'` | `tolerance` ve prefix ile |
| Fuzzy | `fuzzy: 0.2` (edit mesafesi oranı) | `tokenize` / `resolution` ile sınırlı | `tolerance: 1` (yerleşik) |
| Snippet/highlight | Yerleşik highlight yok; `match` alanı var | Yok (uygulama tarafı) | Eklenti/ayrı highlight API [doğrulanmadı] |
| Kalıcılık | `toJSON()` / `MiniSearch.loadJSON()` | Export/import API'si, sürüme bağlı | Persistence plugin'i ile [doğrulanmadı] |
| Türkçe tokenizer/stemmer | Özel `tokenize` + `processTerm` (elle) | Özel encoder (elle) | 30 dil; Türkçe desteği doğrulanmadı |

**Kaynak notları:** MiniSearch dokümantasyonu `tokenize`, `processTerm`, `fuzzy`, `prefix`,
`autoSuggest` seçeneklerini doğruladı (https://github.com/lucaong/minisearch). Orama
dokümantasyonu typo tolerance, `remove` ve "30 dil" özelliğini doğruladı, persistence'ı
ayrı bir plugin olarak listeledi (https://github.com/oramasearch/orama). FlexSearch için
resmi karşılaştırma sayfası bulunamadı; üçüncü taraf karşılaştırmalar sayıları tutarsız
veriyor, bu yüzden hız iddialarını kendi 10k belgelik ölçümünüzle doğrulayın.

**Türkçe metin: büyük/küçük harf ve diakritik**

Türkçede `I`/`ı` ve `İ`/`i` ayrımı nedeniyle varsayılan `toLowerCase()` yanlış sonuç verir:
- `'I'.toLowerCase()` -> `'i'` (Türkçe'de `'ı'` olmalı)
- `'İ'.toLowerCase()` -> `'i̇'` (i + birleşik nokta, 2 kod birimi; Türkçe'de `'i'` olmalı)

Doğru küçültme (Türkçe locale):
```ts
const trLower = (s: string) => s.toLocaleLowerCase('tr-TR'); // 'tr' da çalışır
// trLower('IŞIK') -> 'ışık'; trLower('İSTANBUL') -> 'istanbul'
```

Ancak arama için **hem sorgu hem indeks aynı normalizasyonu** kullanmalı. Pratik yaklaşım:
1. Büyük/küçük: `toLocaleLowerCase('tr-TR')`.
2. Diakritik katlama: `ç->c, ğ->g, ı->i, ö->o, ş->s, ü->u` (ve büyükleri).
   Bu, kullanıcı "isik" yazdığında "ışık"ı da bulmasını sağlar. Ayrı bir "katlanmış"
   alan indekslemek en güvenlisidir (orijinal metin snippet için, katlanmış metin arama için).

```ts
const TR_FOLD: Record<string, string> = {
  ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u',
};
export function foldTurkish(input: string): string {
  return input
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıiöşüâîû]/g, (ch) => TR_FOLD[ch] ?? ch)
    .normalize('NFC');
}
// foldTurkish('IŞIK İstanbul Çiçek') -> 'isik istanbul cicek'
```
Not: `i` ile `ı` aynı katlanır (`ı->i`); bu bilinçli bir kayıptır (ör. "kır"/"kir").
Tam eşleşme gerekiyorsa orijinal metin için ayrıca bir alan tutun.

**MiniSearch örneği (Türkçe tokenizer/processTerm)**
```ts
import MiniSearch from 'minisearch';

const ms = new MiniSearch<{ id: string; title: string; body: string }>({
  fields: ['title', 'body'],
  storeFields: ['title'],
  // Metni kelimelere böl: Unicode harfler dahil (varsayılan tokenizer ASCII odaklı olabilir)
  tokenize: (text) => foldTurkish(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean),
  processTerm: (term) => (term.length > 1 ? term : null), // null/false -> terim atılır
  searchOptions: { prefix: true, fuzzy: 0.2 },
});

ms.addAll(notes);                 // toplu ekleme (10k için hızlı)
ms.remove(oldNote);               // artımlı silme (tam belge nesnesi gerekir)
ms.replace(updatedNote);          // güncelleme: remove+add
const json = JSON.stringify(ms);  // kalıcılık (IndexedDB'ye yaz)
const restored = MiniSearch.loadJSON(json, { fields: ['title', 'body'], tokenize: /* aynı */ });
```
Önemli: sorgu tarafında da aynı normalizasyonu uygulamak için `searchOptions.tokenize`
ve `searchOptions.processTerm` aynı fonksiyonları kullanmalı; yoksa indeks ile sorgu
uyumsuz olur. `loadJSON` çağrısına da aynı `tokenize`/`processTerm` verilmelidir.

**Snippet/highlight:** MiniSearch sonucunda `match` (hangi terim hangi alanda eşleşti)
gelir. Snippet'i kendiniz kesin: orijinal metinde `foldTurkish` ile eşleşen konumu bulup
(diakritik katlanmış metnin indeksini orijinale eşleyerek) `<mark>` ile sarın. Kullanıcı
metnini `innerHTML` ile basmayın; sanitize edin.

**Orama/FlexSearch notu:** Orama'nın yerleşik typo toleransı ve `remove` API'si güçlü,
ancak persistence ayrı plugin, snippet yerleşik değil ve Türkçe stemmer doğrulanmadı.
FlexSearch çok hızlıdır ama fuzzy/snippet ve kalıcılık için daha fazla uygulama kodu
gerekir.

**Öneri (arama):** MiniSearch. Küçük boyut, MIT lisans, artımlı add/remove/replace,
prefix + fuzzy, `toJSON/loadJSON` ile kalıcılık ve özel tokenizer/processTerm hepsi
10k belge için yeterli. Türkçe normalizasyonu kendi `foldTurkish` fonksiyonunuzla
yapın.

Kaynaklar:
- https://github.com/lucaong/minisearch
- https://cdn.jsdelivr.net/npm/minisearch/package.json
- https://github.com/oramasearch/orama
- https://cdn.jsdelivr.net/npm/@orama/orama/package.json
- https://cdn.jsdelivr.net/npm/flexsearch/package.json
- Türkçe büyük/küçük harf kuralları: ECMAScript `toLocaleLowerCase` (locale 'tr')
  davranışı; MDN String.prototype.toLocaleLowerCase.

---

## 4. vite-plugin-pwa (Vite ile)

**Kurulum**
```bash
npm install -D vite-plugin-pwa
```
Peer: Vite `^3 || ^4 || ^5 || ^6 || ^7 || ^8` (sürüm 2.0.0). Güncel Vite ile uyumludur.

**Config (autoUpdate + worker/wasm önbellek + boyut limiti)**
```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Akademik Notlar',
        short_name: 'Notlar',
        lang: 'tr',
        theme_color: '#1f2937',
        display: 'standalone',
        icons: [{ src: 'pwa-192.png', sizes: '192x192', type: 'image/png' }],
      },
      workbox: {
        // pdf.js worker (.mjs) ve olası .wasm dosyalarını precache'e al
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,mjs,wasm}'],
        // Varsayılan 2 MiB; pdf.js worker/wasm dosyaları büyükse yükseltin
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        runtimeCaching: [
          {
            // Ekstra güvence: worker'ı CacheFirst ile tut
            urlPattern: ({ url }) => url.pathname.endsWith('.mjs') && url.pathname.includes('pdf'),
            handler: 'CacheFirst',
            options: { cacheName: 'pdf-worker', expiration: { maxEntries: 5 } },
          },
        ],
      },
      devOptions: { enabled: false }, // geliştirmede SW kapalı: HMR sorunlarını önler
    }),
  ],
  worker: { format: 'es' },
});
```
`workbox` blok adı `generateSW` stratejisinde geçerlidir. `injectManifest` kullanırsanız
aynı seçenekler `injectManifest` altında yer alır.

Uyarılar:
- `maximumFileSizeToCacheInBytes` aşılırsa build dosyayı atlar veya hata verebilir
  (sürüme göre); yüksek değer yerine gereksiz büyük dosyaları `globPatterns` dışında
  bırakmak daha iyidir. PDF dosyalarının kendisini (kullanıcı verisi) precache etmeyin;
  bunlar IndexedDB'de tutulur.
- `pdf.worker.min.mjs` boyutu birkaç MB olabilir; `runtimeCaching` ile önbelleğe alıp
  sürüm değişince `cacheName`'i değiştirerek eski worker'ı temizleyin.

**Bileşen tarafı (autoUpdate ile yeniden yükleme)**
`registerType: 'autoUpdate'` yeni SW aktif olunca sayfayı yeniden yükler. Açık bir not
kaybı riski varsa (yazarken) `registerType: 'prompt'` + `useRegisterSW` ile kullanıcıya
"Güncelle" butonu gösterin:
```ts
import { useRegisterSW } from 'virtual:pwa-register/react';
```

Kaynaklar:
- https://vite-pwa-org.netlify.app/guide/ (Workbox ve seçenek sayfaları)
- https://cdn.jsdelivr.net/npm/vite-plugin-pwa/package.json
- Not: `maximumFileSizeToCacheInBytes` varsayılanı ve sürüm farkları için doğrudan Workbox
  dokümantasyonunu kontrol edin [doğrulanmadı: sayfa içeriği yalnızca kısmen alındı].

---

## 5. Dexie 4 + dexie-react-hooks (PDF Blob saklama)

**Kurulum**
```bash
npm install dexie dexie-react-hooks
```
dexie-react-hooks 4.4.0, `dexie >=4.2.0-alpha.1 <5.0.0` ister; dexie 4.4.7 ile uyumludur.

**Şema ve Blob saklama**
```ts
// src/db/db.ts
import Dexie, { type EntityTable } from 'dexie';

export interface PdfFile {
  id: string;            // uuid
  name: string;
  size: number;
  mime: 'application/pdf';
  createdAt: number;
  blob: Blob;            // IndexedDB Blob'u yapısal olarak kopyalar (structured clone)
}
export interface PdfPageText {
  id: string;            // `${pdfId}:${pageNo}`
  pdfId: string;
  pageNo: number;
  text: string;
}
export interface Note { id: string; title: string; body: object; updatedAt: number; }

export const db = new Dexie('academic-notes') as Dexie & {
  pdfs: EntityTable<PdfFile, 'id'>;
  pdfPages: EntityTable<PdfPageText, 'id'>;
  notes: EntityTable<Note, 'id'>;
};

db.version(1).stores({
  pdfs: 'id, name, createdAt',
  pdfPages: 'id, pdfId, [pdfId+pageNo]',
  notes: 'id, updatedAt',
});
```
Blob, `put` ile doğrudan saklanır (Dexie + IndexedDB structured clone). Blob'u Base64'e
çevirmeyin; boyut ve bellek maliyeti artar.

**dexie-react-hooks**
```tsx
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';

export function PdfList() {
  const pdfs = useLiveQuery(() => db.pdfs.orderBy('createdAt').reverse().toArray(), []);
  if (!pdfs) return <p>Yükleniyor…</p>;
  return <ul>{pdfs.map(p => <li key={p.id}>{p.name}</li>)}</ul>;
}
```
İkinci parametre bağımlılık dizisidir; dışarıdan gelen değer kullanılıyorsa ekleyin.

**Blob'u PDF.js'e vermek** (object URL bellek sızıntısını önleyin)
```ts
const pdf = await db.pdfs.get(id);
const url = URL.createObjectURL(pdf!.blob);
try {
  const doc = await pdfjs.getDocument({ url }).promise;
  // ...
} finally {
  URL.revokeObjectURL(url); // işi bitince serbest bırak
}
```
Alternatif: `pdf.blob.arrayBuffer()` ile `{ data: new Uint8Array(buf) }` verin.

**Safari / iPad caveat'leri** [kısmen doğrulanmadı; MDN/WebKit sürüm notları kontrol edilmeli]
- iOS/iPadOS Safari'de depolama kotası ve silme politikası masaüstünden daha katıdır;
  Safari, 7 gün kullanılmayan web sitesi verisini silebilir (ITP). Ana ekrana eklenmiş
  PWA'lar bu kuralın farklı bir parçası olabilir; test edin.
- Safari'de büyük Blob yazımlarında transaction süresi ve bellek artabilir; PDF'leri
  tek transaction'da değil, tek tek yazın.
- Eski iOS sürümlerinde IndexedDB'de Blob/File saklama hataları raporlanmıştır; cihaz
  testi zorunludur (iPad'de gerçek cihaz).
- Private/gizli sekmede kota çok düşüktür; kullanıcıya uyarı gösterin.

**navigator.storage.persist() (eviction önleme)**
```ts
export async function ensurePersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  const already = await navigator.storage.persisted();
  if (already) return true;
  return navigator.storage.persist(); // true: tarayıcı kalıcı bucket verdi
}
```
- MDN: `persist()` true/false döner; yalnızca güvenli bağlamda (HTTPS veya localhost)
  çalışır; Web Worker'da kullanılamaz. Tarayıcı izin verip vermeyeceğine karar verir
  (kullanıcı etkileşimi/heuristik gerekebilir). Safari/iOS desteği MDN uyumluluk
  tablosunda kontrol edilmeli [doğrulanmadı].
- Uygulama açılışında bir kez çağırın; sonucu ayarlar ekranında gösterin.

**Kota kontrolü**
```ts
const { usage = 0, quota = 0 } = await navigator.storage.estimate();
const ratio = quota ? usage / quota : 0;
if (ratio > 0.8) { /* kullanıcıya uyarı: depolama dolmak üzere */ }
```
PDF yüklemeden önce `file.size` ile kalan alanı karşılaştırın; yetmiyorsa yazmadan
reddedin (yarıda kesilen transaction'ı önler).

**Pitfall'lar**
- `Dexie` `version` artırırken (`db.version(2)`) yalnızca değişen tabloları yazın;
  eski sürümleri silmeyin.
- Dexie'de `Blob` alanını indekslemeyin (`stores` içine koymayın).
- Büyük `useLiveQuery` sorgularında Blob'u geri döndürmeyin; liste sorgusunda
  `.toArray()` yerine metadata alanlarını seçin (`.with`/`.each` veya ayrı tablo kullanın).

Kaynaklar:
- https://dexie.org/docs/ (Dexie docs; Blob sayfası 404 döndü)
- https://cdn.jsdelivr.net/npm/dexie/package.json
- https://cdn.jsdelivr.net/npm/dexie-react-hooks/package.json
- https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist

---

## Recommendations

1. PDF: `pdfjs-dist` (6.5.438) doğrudan kullanın; worker'ı `?url` ile `pdfjs-dist` paketinden alın, `TextLayer` ve kendi overlay katmanınızla highlight yapın.
2. PDF: Highlight koordinatlarını scale-1 birimde veya PDF user-space'te saklayın; zoom değişince yeniden hesaplamayın.
3. PDF: Sayfa bazlı lazy render (görünür ±1..2) + `page.cleanup()` + `doc.destroy()`.
4. Editör: `@tiptap/react` 3.35.2 ile tüm `@tiptap/*` paketlerini aynı sürümde tutun; `immediatelyRender: false` ve `shouldRerenderOnTransaction: false` kullanın.
5. Editör: Dış değişimde `setContent` yalnızca not kimliği değişince, `emitUpdate: false` ile.
6. Editör: Yalnızca MIT eklentileri kullanın; Pro eklentileri eklemeyin (lisans gerekir).
7. Arama: MiniSearch 7.2.0 (MIT). `tokenize` + `processTerm` ile kendi `foldTurkish` (locale 'tr-TR' küçültme + ç/ğ/ı/ö/ş/ü katlama) fonksiyonunuzu hem indeks hem sorguda kullanın.
8. Arama: Snippet'i kendiniz üretin (katlanmış metin üzerinde eşleşme -> orijinal metinde `<mark>`); `innerHTML` yerine sanitize edin.
9. Arama kalıcılığı: `JSON.stringify(ms)` / `MiniSearch.loadJSON` ile IndexedDB'de saklayın; sayfa metinlerini (PDF) notlarla aynı indeks ama ayrı alan olarak ekleyin.
10. PWA: `vite-plugin-pwa` 2.0.0, `registerType: 'autoUpdate'`; `workbox.maximumFileSizeToCacheInBytes` ile yalnızca gerekli dosyaları precache edin; PDF kullanıcı verisini precache etmeyin.
11. Veri: Dexie 4.4.7 + dexie-react-hooks 4.4.0; PDF'leri `Blob` olarak `pdfs` tablosunda tutun, sayfa metinlerini ayrı tabloda.
12. Veri: Açılışta `navigator.storage.persist()` çağırın, `estimate()` ile kota kontrolü yapın; iPad Safari'yi gerçek cihazda test edin (7 gün ITP riski).
