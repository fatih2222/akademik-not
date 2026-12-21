# Şerh (eski adı: Akademik Not)

Kitap ve PDF notların, düzenli ve kolay bulunur. **Sürüm 1.0**

**Canlı uygulama:** https://fatih2222.github.io/akademik-not/

## Ne işe yarar?

- **Kitaplık:** Kitap, makale ve PDF'leri ekle; okuma durumu, ilerleme, kapak, ISBN ile otomatik bilgi.
- **Düzenli notlar:** Kitaba bağlı ya da bağımsız ("Genel notlar") notlar, iç içe alt notlar, `[[not bağlantıları]]`,
  etiketler ve raflar, sabitleme, çöp kutusu (30 gün).
- **PDF okuyucu:** Vurgula ve vurguya bağlı not al, kalem / fosforlu / silgi (avuç içi algılama), sayfa sayfa kaydırma,
  taranmış PDF'lerde metin tanıma (OCR).
- **Zengin editör:** Başlık, liste, tablo, alıntı, çizim blokları; Markdown dosyası içe aktarma.
- **Arama:** Notlarda ve PDF metinlerinde Türkçe karakter duyarlı tam metin arama, komut paleti (Ctrl K).
- **Dışa aktarma ve yedek:** Word, PDF, Markdown; ZIP yedeği, başka cihazdan birleştirme, Google Drive'a otomatik yedek.

## Tablete / telefona kurulum

Tablette veya telefonda Chrome ile uygulamayı aç → **Ana ekrana ekle** / **Uygulamayı yükle**. Kurulduktan sonra
internetsiz de çalışır. Yeni sürüm çıktığında uygulama bir sonraki açılışta kendini sessizce günceller; notların yerinde kalır.

## Verilerin

Verilerin yalnızca bu cihazdaki tarayıcıda durur (IndexedDB); hiçbir sunucuya gönderilmez. Cihazlar arası taşımak
veya yedeklemek için **Ayarlar → Yedekleme** (dosya ya da Google Drive) kullan.

## Geliştirme

```bash
npm install
npm run dev        # geliştirme sunucusu
npm test           # birim testleri (Vitest)
npm run build      # üretim derlemesi (dist/)
npx playwright test  # tablet duman testleri (önce npm run build)
```

Ek komutlar: `npm run typecheck`, `npm run lint`, `npm run shots` (ekran görüntüleri). `main` dalına push edilince
GitHub Actions denetimleri çalıştırır ve GitHub Pages'e yayınlar. Simgeler (favicon, PWA ve maskable ikonlar,
apple-touch-icon) `node scripts/generate-icons.mjs` ile tek tasarımdan üretilir; uygulama içindeki logo
`src/components/ui/AppLogo.tsx`.

## Teknolojiler ve lisanslar

| Kütüphane | Kullanım | Lisans |
| --- | --- | --- |
| React, react-router-dom | Arayüz ve yönlendirme | MIT |
| Vite, vite-plugin-pwa | Derleme ve PWA | MIT |
| Dexie | IndexedDB veri katmanı | Apache-2.0 |
| TipTap | Zengin metin editörü | MIT |
| pdf.js (pdfjs-dist) | PDF görüntüleme | Apache-2.0 |
| MiniSearch | Tam metin arama | MIT |
| tesseract.js | Metin tanıma (OCR) | Apache-2.0 |
| docx | Word dışa aktarma | MIT |
| Inter, Literata | Yazı tipleri | OFL-1.1 |
| lucide | Simgeler | ISC |
| TypeScript, Vitest, Playwright | Dil ve test | Apache-2.0 / MIT |
