# Akademik Not

Kitap ve PDF notların, düzenli ve kolay bulunur.

**Canlı uygulama:** https://fatih2222.github.io/akademik-not/

## Ne işe yarar?

- **Düzenli notlar ve kaynaklar:** Kitap, makale ve PDF kaynaklarını ekle; notlarını etiketler ve koleksiyonlarla düzenle.
- **PDF okuyucu ve vurgulama:** PDF'leri uygulama içinde oku, metni vurgula ve vurguladığın yere bağlı not al.
- **Zengin editör:** Word benzeri editörle başlık, liste, tablo, vurgu gibi biçimlendirmeler kullan.
- **Türkçe karakter duyarlı arama:** Tüm notlarda ve PDF metinlerinde (ı/i, ş/s, ğ/g gibi farklara takılmadan) tam metin arama.

## Tablete / telefona kurulum

Tablette veya telefonda Chrome ya da Safari ile uygulamayı aç → **Ana ekrana ekle** / **Uygulamayı yükle**. Kurulduktan sonra internetsiz de çalışır.

## Verilerin

Verilerin yalnızca bu cihazdaki tarayıcıda durur (IndexedDB); hiçbir sunucuya gönderilmez. Cihazlar arası taşımak için **Ayarlar → Yedekle / Başka cihazdan birleştir** kullan.

## Geliştirme

```bash
npm install
npm run dev        # geliştirme sunucusu
npm test           # testler
npm run build      # üretim derlemesi (dist/)
```

Ek komutlar: `npm run typecheck`, `npm run lint`. `main` dalına push edilince GitHub Actions ile GitHub Pages'e yayınlanır. Simgeler `node scripts/generate-icons.mjs` ile `public/favicon.svg` tasarımından üretilir.

## Teknolojiler ve lisanslar

| Kütüphane | Kullanım | Lisans |
| --- | --- | --- |
| React, react-router-dom | Arayüz ve yönlendirme | MIT |
| Vite, vite-plugin-pwa | Derleme ve PWA | MIT |
| Dexie | IndexedDB veri katmanı | Apache-2.0 |
| TipTap | Zengin metin editörü | MIT |
| pdf.js (pdfjs-dist) | PDF görüntüleme | Apache-2.0 |
| MiniSearch | Tam metin arama | MIT |
| TypeScript, Vitest | Dil ve test | Apache-2.0 / MIT |
