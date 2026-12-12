# Senaryo testlerinden çıkan düzeltmeler — uygulama planı

Kaynak: 13.12.2026 tarihli üç kullanım senaryosu (PDF'li kitap, fiziksel kitap, serbest notlar),
MagicPad 2 yatay (1200×768). Örnek çıktılar: `pdf-ornekleri/` (git dışı).

Bu plan tek seferde, limit sıfırlandıktan sonra uygulanacak. Ana oturum planı okur, aşağıdaki dört
ajanı **aynı anda** başlatır (dosyaları çakışmaz), sonra birleştirir ve doğrular. Ajanlar commit
atmaz; ana oturum commit atar, yüklemeden önce "GitHub'a yükleyeyim mi?" diye sorar.

Genel kurallar (her ajan için): CLAUDE.md ve docs/ARCHITECTURE.md'yi oku. UI metni Türkçe, kod
İngilizce. Yalnızca tasarım jetonları ve ui kit; window.confirm/prompt/alert yok. Her not
düzenlemesi taslak günlüğüne yansımaya devam etmeli. Not eklemenin tek yolu
`useNoteComposer().open(...)`. Saf yardımcılar için Vitest testi, davranış için e2e (magicpad
deseni; `/src` içe aktaran spec'ler `playwright.config.ts` DEV_ONLY listesine ve CI adımına eklenir).

---

## Ajan A — Okuyucudaki not paneli (sorun 1 ve 2)

**Sahip olduğu dosyalar:** `src/components/split/**` (SplitView, SideNotePanel, split.module.css,
quote.ts), `src/pages/PdfPage.tsx`, `src/features/pdf/PdfViewer.tsx` (yalnızca panel genişliği /
çift sayfa etkileşimi), okuyucudaki bildirim çağrıları (`src/features/pdf/**` içindeki toast'lar),
`e2e/hunt-panel.spec.ts` (yeni).

### A1. Varsayılan düzen (değişmeyecek)
Yatay ekranda çift sayfa açıkken not paneli açılınca çift sayfa **tam normal boyutunda** sola
yaslanır, panel kalan alanı alır (şu anki davranış, commit 401318d). Bu "varsayılan"dır.

### A2. Panelin içi dar alana göre (yaklaşık 240–340 px)
Panelde container query kullan (`container-type: inline-size`), genişliğe göre düzen değişsin:
- **Üst satır tek sıra:** not seçici (esnek, kısalır), "+" simge düğmesi (Yeni not; aria-label
  "Yeni not"), boyutlandırma düğmesi (A4), "⋯" menü, kapat (X). Dar modda metinli düğmeler simgeye
  döner; "Notu tam ekranda aç" ⋯ menüsüne taşınır.
- **Başlık kesilmez:** not başlığı panelde alt satıra kayar (`overflow-wrap: anywhere`, en fazla 3
  satır, sonra …). Alt satırda kırıntı yolu: "Üst not: A › B" (küçük, soluk).
- **Editör araç çubuğu taşmaz:** dar modda araç çubuğu iki satıra sarılır ya da sık kullanılanlar
  (kalın, italik, liste, alıntı, sayfa alıntısı) görünür kalır, gerisi "⋯" taşma menüsüne gider.
  Yatay kaydırma yok, yarım kesik simge yok.
- **`/` menüsü** panelin içinde kalır: genişliği `min(320px, panel genişliği − 16px)`, panelin sağ
  kenarına çarparsa sola hizalanır, aşağıda yer yoksa yukarı açılır.
- **Not seçici ağaç gösterir:** açılır liste düz değil; konu notları ve alt notları girintili
  (ağaç sırası), vurgu/alıntı notları ayrı bir "Vurgular" grubunda en altta, sayfa numarasıyla.
  Uzun listede arama alanı.
- Kontrol: 240, 290 ve 340 px panel genişliğinde ekran görüntüsü; hiçbir öğe kesik ya da üst üste
  değil; dokunma hedefleri ≥ 32 px.

### A3. Okuyucuda alt not ve sayfa (Senaryo 1'in ana sorunu)
- "+" düğmesi küçük bir menü açar: **Yeni not** (kitaba bağlı, en üst seviye) ve, bir not açıksa,
  **"<açık notun başlığı>" altına alt not**. Kısayol: panel odaktayken Ctrl+Enter alt not,
  Ctrl+Shift+Enter yeni not (çakışma kontrolü yap).
- Okuyucuda açılan her yeni not, **o an ekrandaki sayfayı** alır (`pageStart`; çift sayfada sol
  sayfa, tek sayfada o sayfa). Böylece kitap sayfasında "Sayfasız"a düşmez.
- Vurgu / yorumlu vurgu / alıntı oluşturulurken, panelde bir not açıksa yeni vurgu notu o notun
  **alt notu** olarak kaydedilir (seçenek: "⋯ → Vurguları açık notun altına ekle", varsayılan açık,
  localStorage'da hatırlanır). Kapalıysa bugünkü gibi en üst seviyede.
- ⋯ menüsünde: "Sayfa aralığı…" (B2'deki tek alanlı girişi kullanır), "Taşı…" (mevcut
  MovePageDialog), "Notu tam ekranda aç".

### A4. Panel boyutunu ayarlama — özel düğme, sıfırla
- Panel üst satırında **ayrı bir "Paneli boyutlandır" düğmesi** (↔ simgesi, aria-pressed). Bu
  düğmeye basılmadıkça hiçbir tutamaç / ayırıcı çizgi görünmez (kafa karışıklığı olmasın).
- Basınca **boyutlandırma modu**: panelin sol kenarında belirgin bir tutamaç çıkar, panelin üstünde
  küçük bir şerit: "Sürükleyerek genişliği ayarlayın · **Sıfırla** · **Bitti**". Tutamaç parmak,
  kalem ve fareyle sürüklenir; klavyede ←/→ 16 px, Shift ile 64 px; Esc ya da Bitti moddan çıkar.
- Genişlik değişince çift sayfa kalan alana **sığacak şekilde küçülür** (panel genişliği kullanıcı
  ayarıyken çift sayfa artık tam boy zorunlu değil). Sınırlar: panel en az 240 px, çift sayfa en az
  480 px (yoksa tek sayfaya düşmeden önce durur).
- Ayar `localStorage` (`akademik-not:reader-panel-width`) içinde, yalnız yatay için saklanır.
- **Sıfırla** ayarı siler ve A1'deki varsayılana döner (çift sayfa tam boy, panel kalan alan).
  Varsayılandayken Sıfırla soluk/devre dışı.
- Dikey ekranda ve dar telefonda bu düğme görünmez (orada panel alttan açılıyor).

### A5. Okuyucudaki bildirimler
- Alıntı sonrası iki bildirim ("Alıntı notu oluşturuldu… Nota ekle" + "Nota eklendi") tek
  bildirime iner. Okuyucuda bildirimler sayfa çubuğunu ve paneli kapatmaz: okuyucu açıkken
  bildirim yığını üst ortaya (araç çubuğunun altına) taşınır ya da çift sayfanın üstünde ortalanır.

**Kabul:** Senaryo 1, okuyucudan hiç çıkmadan baştan sona yapılabiliyor (3 konu, alt notlar, bir
alt-alt not, sayfa aralıkları); 240/290/340 px'te ekran görüntüleri temiz; boyutlandır → sürükle →
yeniden aç → ayar korunuyor → Sıfırla → varsayılan.

---

## Ajan B — Not oluşturma ve not bilgileri (sorun 3, 4 ve küçük sorunların bir kısmı)

**Sahip olduğu dosyalar:** `src/components/notes/autoTitle.ts`, `src/components/notes/pageRange.ts`,
`src/components/compose/**`, not bilgi paneli (NotePage'deki meta paneli ve bileşenleri),
`src/pages/NotePage.tsx`, `src/components/pages/**` (Subpages, PageTree, MovePageDialog,
useRowMenu), `src/components/ui/ToastProvider.tsx`, `e2e/hunt-compose.spec.ts` (yeni).
(A3, sayfa aralığı girişini B'nin bileşeninden kullanır: B bileşeni `src/components/notes/` altında
dışa açar, A yalnızca kullanır.)

### B1. Numaralı başlıklar
- `autoTitle` ilk noktada kesmesin: "1. Bölüm — …", "2.3 Alt başlık", "I. Kısım", "Bkz.", "s.",
  "vb.", "Dr.", tarih ve ondalık sayılar cümle sonu sayılmaz. Kural: başlık = ilk satır (satır
  sonuna kadar); ilk satır 120 karakterden uzunsa ilk gerçek cümle sonunda kes.
- Hızlı not penceresinde ilk satır başlık olduysa gövdeye **tekrar yazılmaz** (başlık = ilk satır,
  gövde = kalan satırlar). Mevcut notlara dokunma; yalnız yeni notlar.
- Testler: yukarıdaki örneklerin hepsi için birim test.

### B2. Sayfa aralığı tek alanda
- Tek bir "Sayfa" alanı her yerde (hızlı not, not bilgi paneli, okuyucu paneli): "12", "12-18",
  "12–18", "12 - 18", "s. 12–18", "12-8" (→ 12–18 değil, hata: "Bitiş başlangıçtan küçük") kabul
  eder; ayrıştırma `pageRange.ts`'te, birim testli. Hata mesajı "Örnek: 12 ya da 12–18".
- Hatalıyken üstteki özet eski değeri göstermez (tutarsızlık kalksın).
- "Kaydet ve yenisi" sayfayı **sıfırlar** (okuyucudan açıldıysa o anki sayfayı alır).
- Kitap sayfasında olmak (route context) ve Ctrl+K → "Yeni not" de kitabı önceden seçsin; hızlı
  not açılınca odak metin alanında, kaynak seçici Tab ile ulaşılabilir.

### B3. Alt sayfa ve taşıma akışı
- "Alt sayfa ekle" sonrası odak yeni notun başlığında; şablon seçici editörü aşağı itmesin (küçük
  bir satır ya da kapanabilir şerit).
- Not sayfasında kısayollar: Ctrl+Alt+N alt not, Ctrl+Alt+Shift+N kardeş not (aynı üst notun
  altına). Kısayol listesine ekle.
- Taşı penceresi: arama kutusunda ↓ listeye geçer, ↑/↓ gezinir, Enter seçili/ilk eşleşmeye taşır.
- Kenar çubuğu ağacında uzun başlıklar: tam başlık `title` ipucu + uzun basınca görünür; derinlikte
  girinti 12 px'e insin, 2 satıra kadar sarılabilsin.

### B4. Bildirim süreleri
- Bildirimler fare/odak üstündeyken duraklıyor; dokunmatikte odak kalıyorsa süre hiç bitmiyor
  olabilir ("Kaynak kitaplığa eklendi" 15 sn+). Dokunmada duraklatma yalnız basılıyken olsun;
  en uzun süre 8 sn.

**Kabul:** "1. Bölüm — Osmanlı'da Batılılaşma" başlığı tam kalıyor ve gövdede tekrar yok;
"12–18" her alanda tek seferde giriliyor; Kaydet ve yenisi sayfayı taşımıyor; klavyeyle alt not ve
taşıma yapılabiliyor.

---

## Ajan C — PDF ve dışa aktarma (sorun 5, 6 ve 7'nin çıktı kısmı)

**Sahip olduğu dosyalar:** `src/features/export/**` (model, html, load, printNote, print,
ExportDialog, PrintNoteDialog, noteTree, docx, markdown), `e2e/hunt-print.spec.ts`.

### C1. Numara çakışması
- Başlık zaten numarayla başlıyorsa (`^\s*(\d+(\.\d+)*|[IVXLC]+)[.)]?\s`, "1. Bölüm" dahil)
  uygulama kendi ağaç numarasını **eklemez** (başlıkta da ağaç kutusunda da).
- Hiç numara yoksa: numaralar dışa aktarma penceresinde "Başlıkları numaralandır" seçeneğiyle
  (varsayılan açık) eklenir. Numara her zaman **yazdırılan notun kendisinden** başlar (1, 1.1 …),
  ağaç kutusundaki numaralarla başlıklardaki numaralar birebir aynı olur.
- Alt not başlık boyutu derinliğe göre küçülür (h1 > h2 > h3), konu başlığıyla aynı boyda değil.
- Alt notlarda kaynakça satırı tekrar etmez (yalnız en üstte; alt notta kaynak farklıysa gösterilir).

### C2. Not bağlantıları
- `noteLink` düğümleri dışa aktarma modelinde kaybolmasın: bağlantılı notun **başlığıyla** metin
  olarak çıksın (başlıklar `load.ts`'te tek sorguda toplanır). PDF'te hedef not aynı belgedeyse
  belge içi bağlantı (`<a href="#note-id">`) ve "→ başlık" biçimi; değilse yalnız italik başlık.
  Word ve Markdown'da da başlık metni ("[[Başlık]]" Markdown'da). Silinmiş hedef: "(silinmiş not)".

### C3. Kitap ve raf çıktısı ağaçlı
- Kitabın bütün notları (Dışa aktar) ağaç sırasıyla: konu notları ve altındaki alt notlar
  girintili başlık seviyeleriyle, numaralı (C1 kuralı). Vurgu/alıntı notları ayrı bir
  **"Vurgular"** bölümünde sayfa sırasıyla en sonda (ya da seçenekle ait oldukları notun altında).
- Raf çıktısı: rafa eklenen notların **alt notları da** gelir ("Alt notları da ekle", varsayılan
  açık). Kaynaksız raflarda "Kaynaksız notlar" başlığı ve "Serbest:" ön eki çıkmaz; raf adı başlık
  olur. Kaynak yoksa "Atıf biçimi" ve "Gruplama" seçenekleri pencerede gizlenir.
- Kitap/raf çıktısında üstte bir **İçindekiler** (ağaç şeması, mevcut `.tree` görünümüyle,
  "bu not" rozeti olmadan).

### C4. Sayfa düzeni kontrolü
- Gerçek A4 PDF'te (Playwright `page.pdf`, `preferCSSPageSize`) üç senaryonun çıktılarını üret,
  `pdf-ornekleri/` içine yaz ve sayfa geçişlerini gözle kontrol et: başlık sayfa sonunda yalnız
  kalmıyor, tablo ve çizim bölünmüyor, her alt not yeni sayfada, sayfa numaraları var.

**Kabul:** Çift numara yok; "Ayrıca bkz. Tanzimat Fermanı ile karşılaştırınız." tam çıkıyor; kitap ve
raf PDF'i ağaçlı ve içindekilerli; `pdf-ornekleri/` yeni çıktılarla güncel.

---

## Ajan D — Kitap sayfası, raflar ve kitaplık (sorun 7'nin arayüz kısmı ve küçük sorunlar)

**Sahip olduğu dosyalar:** `src/pages/SourceDetailPage.tsx`, `src/pages/CollectionDetailPage.tsx`
(+ CSS), `src/pages/SourcesPage.tsx`, `src/components/library/**`, `src/components/ui/BookCover.tsx`,
`src/features/citation/**`, rafa atama arayüzü (not bilgi panelindeki "Raflar" alanı hariç — o B'de;
D yalnız raf sayfasını ve toplu atamayı yapar), `e2e/hunt-library2.spec.ts` (yeni).

### D1. Kitap sayfasında ağaç
- Notlar listesinde görünüm seçici: **Ağaç** (varsayılan; konu notları ve alt notları girintili,
  açılır/kapanır) | **Sayfa sırası** (bugünkü düz liste). Seçim kitap başına hatırlanır.
- Vurgu/alıntı notları ağaç görünümünde ayrı tutulur (zaten "Vurgular" bölümü var); notlar listesi
  konu notlarıyla karışmaz.

### D2. Raflar
- Raf sayfasında kaynak yoksa boş "Kitaplar ve kaynaklar" bloğu gizlenir; notlar ağaçlı gösterilir.
- Bir notu rafa eklerken "Alt notlarıyla birlikte" seçeneği (varsayılan açık).
- "Raflar" kenar çubuğunda "Daha fazla" altından ana listeye çıkarılsın (kullanıcı onayı gerekmez;
  sıralama: Ana Sayfa, Kitaplık, Notlar, Raflar, Ara, Ayarlar).

### D3. Kitaplık ve kaynakça küçükleri
- "Kitap ekle" penceresine isteğe bağlı **PDF ekle** alanı (seçilirse mevcut `usePdfUpload` akışı
  kitapla birlikte çalışır).
- Türkçe ek uyumu: yıl ekleri okunuşa göre ("1964'te", "1965'te", "1970'te", "1980'de", "2000'de",
  "1923'te"); birim testli tablo (son rakam / onluk / yüzlük / binlik okunuşu).
- Baskı alanı: "5", "5.", "5. baskı" hepsi "5. baskı" olarak tek kez yazılır; alanda ipucu
  "Örnek: 5".
- Kapak: `toLocaleUpperCase('tr')` (NİYAZİ), kelime ortasından bölme yok (`hyphens: manual`,
  `overflow-wrap: normal`, sığmazsa yazı küçülür).
- Uzun başlık alanı kesmesin (alan genişler ya da çok satırlı olur).
- Erişilebilirlik: etiket girişi ve sayfa alanları görünür ya da `aria-label` ile adlandırılsın
  (`getByRole('textbox', { name: … })` bulabilsin).

**Kabul:** Kitap sayfasında ağaç görünüyor; raf PDF'ine alt notlar giriyor (C ile birlikte);
"1964'te", "5. baskı", "NİYAZİ" doğru.

---

## Birleştirme ve doğrulama (ana oturum)

1. Dört ajan bitince `git status` ile dosya çakışması olmadığını kontrol et.
2. Tüm kontroller: `npm run typecheck`, `npm run lint` (0 hata), `npm test`, `npm run build`,
   `npx playwright test`, ve dev-only spec'ler:
   `PW_DEV=1 npx playwright test e2e/hunt-*.spec.ts --project=magicpad-landscape`.
3. **Senaryoları yeniden koş:** aynı üç senaryo ajanını (`docs/plans/senaryo-testi-brief.md` kalıbı,
   Sonnet, portlar 4201–4203) yeniden çalıştır; raporda bu plandaki maddelerin her biri için
   "çözüldü / hâlâ var" yazsınlar. Senaryo 1 bu kez okuyucudan hiç çıkmamalı.
4. Panel ekran görüntülerini (240/290/340 px, boyutlandırma modu, Sıfırla sonrası) ve
   `pdf-ornekleri/` altındaki yeni PDF'leri kullanıcıya göster.
5. Commit'ler: ajan başına bir commit (A: panel, B: not oluşturma, C: dışa aktarma, D: kitaplık),
   mesaj sonunda Co-Authored-By satırı. Sonra "GitHub'a yükleyeyim mi?".

## Model ve maliyet
Dört uygulama ajanı Sonnet; A en görünür iş olduğu için ana oturum A'nın ekran görüntülerine
mutlaka bakar. Senaryo tekrarları Sonnet. Küçük düzeltmeleri ana oturum doğrudan yapar.
