# Pagery (v1.3.6)

[![Sürüm](https://img.shields.io/github/v/release/DttHiper/Pagery?color=6366f1&label=S%C3%BCr%C3%BCm)](https://github.com/DttHiper/Pagery/releases/latest)
[![İndirmeler](https://img.shields.io/github/downloads/DttHiper/Pagery/total?color=4f46e5&label=%C4%B0ndirmeler)](https://github.com/DttHiper/Pagery/releases)
[![Lisans](https://img.shields.io/github/license/DttHiper/Pagery?color=10b981&label=Lisans)](./LICENSE)
![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-1e293b)
![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111827)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Çevrimdışı](https://img.shields.io/badge/Gizlilik-%25100%20Yerel%20%26%20%C3%87evrimd%C4%B1%C5%9F%C4%B1-0f766e)

**Pagery**, **Tauri v2 (Rust)**, **React**, **TypeScript**, **Vite** ve **Tailwind CSS** ile geliştirilmiş açık kaynaklı, %100 yerel ve çevrimdışı çalışan masaüstü PDF düzenleyicisidir. Görüntüleme, düzenleme, imzalama, birleştirme ve dışa aktarma dahil tüm işlemler buluta yükleme veya telemetri olmadan tamamen cihazınızda çalışır.

[English Documentation (README.md)](./README.md)

---

## Özellikler

- **Yüksek DPI Görüntüleyici ve Gezinme**
  - Yerel dosya seçici (`Ctrl/Cmd+O`) veya pencereye sürükle-bırak ile PDF açma.
  - Yerel olarak paketlenmiş `pdfjs-dist` worker ile `devicePixelRatio` destekli net sayfa çizimi.
  - Akıcı, imleç odaklı yakınlaştırma kontrolleri (`-`, `+`, Genişliğe Sığdır, Sayfaya Sığdır, doğal izleme dörtgeni kıstırma hareketi ve `Ctrl/Cmd + Tekerlek`, titreşimsiz yüksek DPI yeniden çizimi), akıcı kaydırma, sayfa sayacı ve daraltılabilir sol küçük resim paneli.
  - Parola korumalı veya bozuk PDF dosyaları için çökmeden, yerelleştirilmiş hata yönetimi.
- **Sayfa Yönetimi (`pdf-lib`)**
  - Küçük resim kenar çubuğunda sürükle-bırak ile sayfa sıralama.
  - Sayfa döndürme (`90° Sağa / Sola`), sayfa çoğaltma, silme, seçili sayfaları yeni PDF'e ayırma ve başka bir yerel PDF dosyasını ekleme/birleştirme.
- **Düzenleme ve Açıklama Araçları**
  - **Seç (`V`)**: Yerleştirilen nesneleri seçme, taşıma, yeniden boyutlandırma, özelliklerini düzenleme veya silme (`Delete` / `Backspace`).
  - **Metin Kutusu (`T`)**: Yerel **Noto Sans**, **Noto Serif** ve **Noto Sans Mono** yazı tipleriyle tam Türkçe/UTF-8 (`ğ ş ı İ ö ü ç`) desteği, yazı tipi ailesi, boyut, kalın, italik, renk, hizalama ve isteğe bağlı opak arka plan yaması.
  - **Doğrudan PDF Metin Düzenleme (`E` veya `V` Modunda Çift Tıklama)**: Mevcut PDF metnine tıklayarak yazı tipi ailesini (Serif/Sans/Mono), kalın/italik stilini, kalibre edilmiş boyutunu ve mürekkep rengini algılar, tek satırda hiçbir harf/işaret kaybı olmadan kesintisiz düzenleme açar, vektör denklemleri/görselleri sürükleyerek düzenlemeye olanak tanır ve dışa aktarımda Rust (`lopdf`) ile PDF içerik akışını doğrudan günceller.
  - **Vurgula (`H`) ve Şekiller (`R`)**: Yarı saydam vurgulayıcı, dikdörtgen, çizgi, ok ve opak kapatma/beyazlatma kutusu.
  - **Çizim (`P`) ve İmza (`S`)**: Akıcı serbest çizim kalemi ve yerel kalıcılığa sahip İmza Stüdyosu (fare/izleme dörtgeni ile çizim veya yerel PNG içe aktarma).
- **Doğru Dışa Aktarım ve Sıkıştırma**
  - **Tahribatsız düzenleme ve Geri Al / Yinele**: `Ctrl/Cmd+Z` ve `Ctrl/Cmd+Shift+Z` geçmişi; değişiklikler yalnızca Kaydet/Dışa Aktar (`Ctrl/Cmd+S` / `Ctrl/Cmd+Shift+S`) sırasında PDF'e işlenir.
  - **Döndürme ve CropBox uyumlu dışa aktarım**: `0°`, `90°`, `180°` ve `270°` döndürülmüş sayfalar ile sıfırdan farklı CropBox kaymaları için hassas koordinat dönüşümü.
  - **Sıkıştırarak Dışa Aktar**: Büyük taranmış PDF dosyalarını küçültmek için yerel kalite kaydırıcılı JPEG sıkıştırmalı dışa aktarım.
- **Arayüz, Dil Desteği ve Güncellemeler**
  - Varsayılan Koyu Tema ve Açık Tema geçişi sunan minimalist stüdyo arayüzü.
  - Üst çubuktan anında **İngilizce (`en`)** ve **Türkçe (`tr`)** dil değişimi.
  - Açılışta otomatik güncelleme denetimi (**Şimdi Güncelle** ile canlı indirme/kurulum ilerleme çubuğu eşliğinde uygulama içi otomatik indirme, kurulum ve yeniden başlatma, **Sonra Hatırlat**, **Bu Sürümü Atla**) ve yerel uygulama menüsünde **Check for Updates...** seçeneği.

---

## Klavye Kısayolları

| Kısayol | İşlem |
| --- | --- |
| `Ctrl/Cmd + O` | PDF Aç |
| `Ctrl/Cmd + S` | PDF Kaydet |
| `Ctrl/Cmd + Shift + S` | Farklı Kaydet |
| `Ctrl/Cmd + Z` | Geri Al |
| `Ctrl/Cmd + Shift + Z` | Yinele |
| `Ctrl/Cmd + Tekerlek` | Yakınlaştır / Uzaklaştır |
| `Ctrl/Cmd + +` / `-` | Yakınlaştır / Uzaklaştır |
| `Ctrl/Cmd + 0` | Genişliğe Sığdır |
| `V` | Seç aracı |
| `T` | Metin Kutusu aracı |
| `E` | Akıllı Metin Düzenle aracı |
| `H` | Vurgulama aracı |
| `R` | Etkin Şekil aracı (Dikdörtgen / Çizgi / Ok / Beyazlat) |
| `P` | Serbest Çizim aracı |
| `S` | İmza aracı |
| `Delete` / `Backspace` | Seçili nesneyi sil |
| `Esc` | Seçimi temizle ve Seç aracına dön |

---

## Teknoloji Yığını

- **Masaüstü Kabuğu**: Tauri v2 (Rust), `@tauri-apps/plugin-dialog` ve `@tauri-apps/plugin-fs`
- **Ön Yüz**: React 19, TypeScript, Vite, Tailwind CSS v4, `lucide-react`
- **PDF Görüntüleme**: `pdfjs-dist` (yerel olarak paketlenmiş worker)
- **PDF İşleme ve Dışa Aktarım**: `pdf-lib` + `@pdf-lib/fontkit` ve yerel SIL OFL 1.1 `NotoSans-Regular.ttf` / `NotoSans-Bold.ttf`

---

## Yerel Geliştirme ve Masaüstü Derleme

### Gereksinimler

- **Node.js** (v20+) ve **npm**
- **Rust** araç zinciri (`rustc`, `cargo`) ve Tauri v2 sistem gereksinimleri

### Komutlar

```bash
# Bağımlılıkları yükle
npm install

# Tauri masaüstü geliştirme modunda çalıştır
npm run tauri dev

# Tip kontrolü ve testleri çalıştır
npx tsc --noEmit
npm test

# Rust arka uç testleri ve clippy kontrolü
cd src-tauri && cargo test && cargo clippy -- -D warnings

# Yerel masaüstü sürüm paketlerini derle (depo kökünde Pagery.app, Pagery.dmg ve Pagery-Windows-x64.zip üretir)
bash scripts/build_macos.sh
bash scripts/build_windows.sh

# Veya mevcut işletim sistemi için doğrudan Tauri CLI ile derle
npm run tauri build
```

> **Not**: Çok sayfalı Türkçe UTF-8, döndürülmüş, yalnızca görsel ve bozuk sentetik test PDF dosyalarını `test-pdfs/` klasörüne üretmek için:
> ```bash
> node scripts/generate-test-pdfs.mjs
> ```

---

## Proje Yapısı

```text
Pagery/
├── LICENSE
├── README.md
├── README.tr.md
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── scripts/
│   ├── build_macos.sh
│   ├── build_windows.sh
│   └── generate-test-pdfs.mjs
├── src/
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   ├── vite-env.d.ts
│   ├── assets/
│   │   └── fonts/
│   │       ├── NotoSans-Regular.ttf
│   │       ├── NotoSans-Bold.ttf
│   │       ├── NotoSans-Italic.ttf
│   │       ├── NotoSans-BoldItalic.ttf
│   │       ├── NotoSerif-Regular.ttf
│   │       ├── NotoSerif-Bold.ttf
│   │       ├── NotoSerif-Italic.ttf
│   │       ├── NotoSerif-BoldItalic.ttf
│   │       ├── NotoSansMono-Regular.ttf
│   │       ├── NotoSansMono-Bold.ttf
│   │       └── OFL.txt
│   ├── components/
│   │   ├── AnnotationOverlay.tsx
│   │   ├── CompressModal.tsx
│   │   ├── DocumentViewer.tsx
│   │   ├── PageCanvas.tsx
│   │   ├── PropertiesPanel.tsx
│   │   ├── SignatureModal.tsx
│   │   ├── ThumbnailSidebar.tsx
│   │   ├── ToastBanner.tsx
│   │   ├── TopToolbar.tsx
│   │   ├── UpdateModal.tsx
│   │   └── WelcomeScreen.tsx
│   ├── i18n/
│   │   ├── en.json
│   │   ├── tr.json
│   │   └── index.tsx
│   ├── lib/
│   │   ├── __tests__/
│   │   │   ├── documentReducer.test.ts
│   │   │   ├── pdfCoordinates.test.ts
│   │   │   ├── pdfExportIntegration.test.ts
│   │   │   ├── pdfViewer.test.ts
│   │   │   ├── textEditHelpers.test.ts
│   │   │   └── zoomUtils.test.ts
│   │   ├── pdfCoordinates.ts
│   │   ├── pdfExporter.ts
│   │   ├── pdfViewer.ts
│   │   ├── platform.ts
│   │   ├── textEditHelpers.ts
│   │   └── zoomUtils.ts
│   ├── store/
│   │   └── documentReducer.ts
│   └── types/
│       └── pdf.ts
└── src-tauri/
    ├── Cargo.toml
    ├── Cargo.lock
    ├── build.rs
    ├── tauri.conf.json
    ├── capabilities/
    │   └── default.json
    ├── icons/
    └── src/
        ├── main.rs
        ├── lib.rs
        └── commands/
            ├── mod.rs
            ├── files.rs
            ├── pdf_edit.rs
            ├── signatures.rs
            └── updater.rs
```

---

## Lisans

MIT Lisansı — ayrıntılar için [LICENSE](./LICENSE) dosyasına bakın.
