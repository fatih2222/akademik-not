# Akademik Not — sonraki tur: iş bölümü (UYGULANDI 2026-12-21)

Hazırlandı: 2026-12-21, temel: `main` = 27c04b9 (CI yeşil). Durum: **uygulandı 2026-12-21**, yerel commit'ler, push yok.
Kararlar: Aşama 3 sonraya; yapıştırmada yalnızca "Biçimlendir" önerisi; kapanışta yalnızca ekran görüntüsü incelemesi.

**Nasıl gitti (plandan sapmalar):**
- Aşama 0'da Gemini bulguları Playwright ile ölçüldü. Gerçek çıkan tek sıçrama ana ekrandı ("Okumaya devam et"
  yüklemeden sonra 215 → 441 px kayıyordu). Arama sekmesi, kenar çubuğu boş metni, notun boş açılması
  tekrarlanmadı; koyu tema metni zaten #F5F5F7, dil zaten "Türkçe", palet çerçevesi zaten kapalıydı.
  Bu yüzden 2a ve 2b işçiye gitmeden burada yapıldı (küçük iş, CLAUDE.md kural 1).
- 1b'de çoklu dosya için kitap seçici yok: notlar Genel notlar'a gider (Notlar'daki toplu taşıma ile kitaba alınır).
- `CLAUDE.md` "Open ideas" düzeltmesi bu oturumda yapılmadı (Kontrol Merkezi'ne öneri olarak bırakıldı).
- Commit'ler: 3c0397f (1a), 97d5526 (2a), 4248633 (2b), 6eec6d0 (1b), ac33987 (4), palet çerçevesi (son inceleme).

## Durum değerlendirmesi (kısa)
- Uygulama olgun: kitap/PDF kitaplığı, not ağacı, alt sayfalar, `[[bağlantı]]`, OCR, dışa aktarma (Word/PDF/MD),
  yedek (ZIP + birleştirme), Apple tarzı tasarım, MagicPad 2 (1200×640) için ölçülmüş düzen.
- **`CLAUDE.md`'deki "Açık fikirler" listesi eskimiş.** Kodda zaten var:
  - **Google Drive**: `src/features/drive` — OAuth (GIS, `drive.file`), istemci kimliği girili, otomatik yedek
    (değişiklikten 2 dk sonra), elle geri yükleme / birleştirme. Eksik olan yalnızca *senkron*: başka cihazdaki
    yeni yedeği kendiliğinden fark edip almak.
  - **Kalem**: PDF üzerinde kalem/fosforlu/silgi (`InkLayer`, avuç reddi), notlarda çizim bloğu (`DrawingView`).
    Eksik olan: el yazısını metne çevirme.
  - **PDF'te kaydırarak sayfa çevirme**: "Sayfa sayfa" modu (`paged.ts`, `classifySwipe`, kenar dokunuşları).
- **Markdown'dan içe aktarma** gerçekten yok; ama ayrıştırıcı hazır: `.agy/bench/*.diff` içindeki dört çözümün
  dördü de 39/39 gizli kabul testini geçti (`.agy/eval/<model>/markdownImport.hidden.test.ts`, `.hard.test.ts`).
- Gemini incelemelerinden (`shots/review.md`, `shots/video-review.md`) bir kısmı 37a4552 ve 27c04b9'da düzeldi.
  Açık görünenler (doğrulanmadı): ham dil kodu `tr` (kodda `Intl.DisplayNames` yok), "Kitapsız notlar" /
  "Genel notlar" / "Serbest" ad karmaşası, palet kutusunda ham odak çerçevesi, kenar çubuğu ve aramada
  "yükleniyor" ile "boş" durumunun karışması (sahte "Sonuç bulunamadı", boş kenar çubuğu metni, aramadan açılan
  notun 1-2 sn boş görünmesi, ana ekranın yüklenince aşağı kayması), toast'ın içeriğin üstüne binmesi.

## Hedef
1. Markdown notlarını uygulamaya almak (dosyadan ve yapıştırarak).
2. İncelemelerden kalan, gerçekten var olan cila ve "yükleme sıçraması" sorunlarını kapatmak.
3. `CLAUDE.md`'yi gerçeğe uydurmak.
4. (Kullanıcı isterse) Drive'da "diğer cihazdaki değişiklikleri al".

## Sabit kurallar (bütün işler için)
- UI metni Türkçe; kod, adlar, yorumlar İngilizce. TS 7 `erasableSyntaxOnly` (enum yok, ctor param property yok).
- Not eklemenin tek yolu `useNoteComposer().open(...)`; taslak günlüğü (`draftJournal.ts`) korunur.
- Yeni npm paketi yok. Dexie şeması değişmez (bu turda migration yok).
- İşçiler commit/push yapmaz, config'e dokunmaz (`AGENTS.md`); her iş `.agy/task.md` ile kesin tarifle verilir
  (dosyalar, adlar, kurallar, uç durumlar), kabul testlerim depo dışında (`.agy/eval/…`, gitignore'da).
- Her aşama sonunda burada: `npm run typecheck` · `lint` · `test` · `build` · `npx playwright test` +
  CI'ın yalnız-dev Playwright seti. Hepsi yeşil olmadan commit yok.
- `git push` yok. Sonunda "GitHub'a yükleyeyim mi?" diye sorulur.
- Gemini web uygulaması kullanılmaz (kullanıcının derslerine ayrılmış). Yalnızca Antigravity (`agy`).

## Aşamalar
Hepsi **sıralı**: aynı anda tek işçi (CLAUDE.md "one worker at a time per set of files"); 1b, 2a ve 2b
`NotePage`, `Sidebar`, `SearchPage` gibi ortak dosyalara dokunuyor. Paralellik kazancı küçük, çakışma riski büyük.

### Aşama 0 — ben (≈5 çağrı, işçi yok)
- `CLAUDE.md` "Open ideas" bölümünü düzelt: Drive yedeği, PDF kalemi, sayfa sayfa modu var; açık kalanlar
  "Drive senkronu (otomatik alma)", "el yazısı → metin", "Markdown içe aktarma" (bu turda).
- `npm run shots` ile güncel ekranları al; Aşama 2'nin bulgu listesini koda bakarak doğrula (Gemini'nin
  iddialarının yaklaşık yarısı kayıt hatası çıkıyordu). Yalnızca doğrulananlar Aşama 2'ye girer.
- Commit: `docs: open ideas match the code`.

### Aşama 1 — Markdown içe aktarma
**1a. Ayrıştırıcı — ben, işçi yok** (kod hazır, yeniden yazdırmak kota israfı)
- `.agy/bench/` içinden en derli toplu çözüm alınır (tercihen `claude-opus-5-5-low.diff`, 743 satır; o olmazsa
  `claude-sonnet-5-5-medium.diff`). `scripts/agy-bench.cmd` kısmı hariç `git apply`.
- Kabul: kendi testleri + `.agy/eval/…/markdownImport.hidden.test.ts` ve `.hard.test.ts` + `perf.test.ts`
  (2000 maddelik liste < 1 sn) yeşil. Ek test: `noteToMarkdown(x)` → `markdownToDoc` → aynı belge (gidiş-dönüş),
  başlık, liste, görev, tablo, alıntı, kod, bağlantı için.
- Commit: `feat(notes): Markdown to editor document parser`.

**1b. Arayüze bağlama — Gemini 4 Hydrogen (`gemini-4-hydrogen-medium auto`), başarısızsa Neon**
- `NoteComposer`: yeni seçenek `initialMarkdown?: string` → `markdownToDoc`; başlık = ilk `# H1` (yoksa dosya adı,
  `.md` atılır), H1 gövdeden çıkarılır. `initialText` davranışı aynen kalır.
- "Markdown içe aktar" girişi: Tüm Notlar sayfasının menüsü + Ayarlar → Yedekleme altında bir satır.
  Dosya seçici `.md,.markdown,.txt`, çoklu seçim.
  - Tek dosya → composer açılır (kullanıcı kitap/raf seçip kaydeder).
  - Çok dosya → onay penceresi ("N not içe aktarılsın mı? Kitap: [seçici]") → notlar doğrudan oluşturulur
    (toplu iş composer'ın tek-not akışına uymuyor; bu istisna `ARCHITECTURE.md`'ye yazılır), sonunda toast
    "N not içe aktarıldı", hatalı dosyalar adıyla listelenir. 2 MB üstü dosya atlanır.
- Yapıştırma: editörde düz metin yapıştırılırken metin açıkça Markdown ise (en az iki ayrı işaret: `#`, `- `,
  `1. `, `|---`, ```` ``` ````) "Markdown olarak dönüştür" önerisi çıkar (toast düğmesi, varsayılan düz metin).
  Sessiz otomatik dönüştürme yok.
- Kabul/test: birim (başlık çıkarma, dosya adı, boyut sınırı, Markdown sezgisi doğru/yanlış pozitif); Playwright
  (`e2e/hunt-import.spec.ts`, magicpad-landscape): iki `.md` dosyası seç → iki not, tablo ve görev listesi
  editörde görünür; tek dosya → composer dolu açılır. Testleri ben yazarım (işçiye vermem).
- Commit: `feat(notes): import Markdown files and convert pasted Markdown`.

### Aşama 2 — inceleme bulgularından kalanlar (Aşama 0'da doğrulananlar)
**2a. Yükleme durumları — Gemini 4 Hydrogen** (mantık işi, önce bu: sıçramalar dokunmayı şaşırtıyor)
- Kural: `useLiveQuery` sonucu `undefined` = yükleniyor; o sürede "boş" metni/ekranı asla gösterilmez.
  - Arama: sekme/filtre değişirken önceki sonuç listesi korunur; "Sonuç bulunamadı" yalnızca sonuç 0 iken.
  - Kenar çubuğu: "Bir kitaba bağlı olmayan notlarınız…" yalnızca veri gelip liste boşsa.
  - Not sayfası: içerik gelene kadar yer tutucu ve `0 kelime` sayacı gizli.
  - Ana ekran: yedek bandı ve "Kaldığın yerden devam" sabit yükseklikli yer tutucularla; veri gelince içerik
    aşağı kaymaz.
- Test: birim (durum seçicileri), Playwright: arama sekmesi değişiminde "Sonuç bulunamadı" hiç görünmez
  (MutationObserver ile), ana ekranda "Okumaya devam et"in `top` değeri yüklemeden sonra değişmez.

**2b. Görsel cila — Gemini 4 Hydrogen** (küçük CSS/TSX işleri, tek görevde toplanır)
- Doğrulananlardan örnek liste: dil kodu → `Intl.DisplayNames('tr', {type:'language'})` ("Türkçe");
  kitapsız notlar için tek ad ("Genel notlar") her yerde; palet `<input>` odak çerçevesi; arama kutusunda `×`
  temizleme; seçili kenar çubuğu öğesi nötr dolgu (birincil mavi yalnız "+ Not ekle"); toast içerik sütununda
  değil alt sağda; koyu temada gövde metni `#E5E5EA`.
- Test: mevcut testler + `npm run shots` ile önce/sonra karşılaştırması (ben bakarım).
- Commit'ler: `fix(ui): loading states never flash empty screens`, `fix(ui): polish from the visual review`.

### Aşama 3 — SONRAYA BIRAKILDI (kullanıcı kararı): Drive "diğer cihazdaki değişiklikleri al"
Yeni OAuth yok (mevcut `drive.file` ve token yeterli), ama veri birleştirmesine dokunur: orta risk.
- Uygulama açılınca ve görünür olunca, geçerli token varsa (popup açmadan) Drive'daki en yeni yedeğe bakılır;
  başka cihazdan ve yerelden yeniyse Ana Sayfa'da bant: "Başka cihazda yeni değişiklikler var — Al".
  "Al" = mevcut `downloadDriveBackup` + `mergeBackup` (birleştir, asla "tümünü değiştir" değil).
- Gereken: cihaz kimliği (localStorage, rastgele) yedek dosyasının `appProperties`'ine; `helpers.ts`'te saf
  karar fonksiyonu `shouldOfferPull(remote, local, deviceId)`.
- Model: Hydrogen, tarif çok kesin; birleştirme mantığına dokunulmaz (yalnızca çağrılır).
- Test: saf karar fonksiyonu birim testleri; `e2e/drive.spec.ts`'teki sahte Drive ile iki cihaz senaryosu
  (A not yazar → yedek → B açılır → bant → Al → not B'de, B'nin kendi notu da duruyor).
- Tam otomatik (sorusuz) senkron bu turda yok: sessiz birleştirme hatası veri kaybı gibi görünür.

### Aşama 4 — ben: kapanış
- Bütün kontroller + yalnız-dev Playwright seti; `npm run shots`; isteğe bağlı `npm run review`
  (Gemini 4 Neon, salt okunur; video incelemesi yok, kotası boşa gider).
- Tablette son bakış için kullanıcıdan Ayarlar → Tanılama raporu istenebilir.
- `CLAUDE.md` / `ARCHITECTURE.md` güncel; bu dosyanın başlığı "UYGULANDI" olur. "GitHub'a yükleyeyim mi?"

## Model ve maliyet özeti
| iş | kim | tahmini kota |
|---|---|---|
| 0, 1a, 4 | ana oturum (Opus) | Claude planı: ~25-35 çağrı toplam; en büyük gider |
| 1b, 2a, 2b, (3) | Gemini 4 Hydrogen medium, `auto` | her biri ~%0,1-0,3 haftalık Gemini |
| yedek | Gemini 4 Neon medium | ~%0,6-2 |
| son inceleme | `npm run review` (Neon) | ~%1-2 |
- Claude Sonnet/Opus via agy yalnızca Hydrogen ve Neon ikisi de başarısız olursa (karmaşık iş ~%20 beş saatlik).
- Claude Code alt ajanı kullanılmaz (Playwright döngüsünü ben yürütürüm).
- Ana oturumu kısa tutmak için her aşama ayrı yeni oturumda da başlatılabilir; plan dosyası bağlamı taşır.

## Riskler
- Markdown yapıştırma sezgisi yanlış pozitif verebilir → bu yüzden yalnızca öneri, varsayılan düz metin.
- Toplu içe aktarma composer kuralına istisna → açıkça belgelenir, tek dosya yine composer'dan geçer.
- Aşama 2 bulgularının bir kısmı kayıt hatası olabilir → Aşama 0 doğrulaması bunu ayıklar.
- Aşama 3 birleştirmeyi tetikler; tombstone kuralları test edilmiş olsa da gerçek iki cihazda denenmedi →
  tablet + bilgisayarda elle deneme şart.

## Sonraya bırakılanlar
- **Drive: "Başka cihazda yeni değişiklikler var — Al" bandı** (Aşama 3, yukarıdaki tarif hazır): kullanıcı şimdilik
  istemedi.
- **Gemini incelemesinin tasarım tercihi olan önerileri**: seçili kenar çubuğu satırının mavi dolgusu (iPadOS
  deseni, bilerek seçilmiş), toast yeri, not meta satırında `·` ayırıcı.
- **Tam otomatik Drive senkronu** (sorusuz, arka planda çift yönlü): çakışma arayüzü ve gerçek iki cihaz testi
  ister; Aşama 3'ün bandı bir süre kullanılıp ihtiyaç görülürse.
- **El yazısı → metin** (kalemle yazılanı tanıma): tarayıcıda ücretsiz/çevrimdışı iyi bir Türkçe tanıyıcı yok;
  bulut API'si (anahtar, maliyet, gizlilik) ya da büyük bir model dosyası gerekir. Önce araştırma turu.
- **Markdown'a ek biçimler** (Obsidian `[[bağlantı]]` → not bağlantısı, görseller, ön bilgi/frontmatter):
  temel içe aktarma kullanıldıktan sonra.
- Arama sonuçlarında not gövdesinin önbellekten anında gelmesi (rota öncesi ön yükleme): 2a yer tutucusu
  yetmezse.
