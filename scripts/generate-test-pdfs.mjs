import fs from 'node:fs';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

const OUT_DIR = path.resolve(process.cwd(), 'test-pdfs');
const FONT_PATH = path.resolve(process.cwd(), 'src/assets/fonts/NotoSans-Regular.ttf');

// Minimal 1x1 PNG
const SAMPLE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAADElEQVR42mP8z8AAAAMBAQAY/fL6AAAAAElFTkSuQmCC',
  'base64',
);

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. Multi-page + Turkish UTF-8 PDF
  {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const fontBytes = fs.readFileSync(FONT_PATH);
    const noto = await doc.embedFont(fontBytes, { subset: true });

    const p1 = doc.addPage([595, 842]);
    p1.drawText('Pagery Test Document — Sayfa 1', {
      x: 50,
      y: 770,
      size: 20,
      font: noto,
      color: rgb(0.1, 0.1, 0.2),
    });
    p1.drawText('Türkçe karakterler: ğ ş ı İ ö ü ç Ğ Ş I İ Ö Ü Ç', {
      x: 50,
      y: 730,
      size: 13,
      font: noto,
      color: rgb(0.2, 0.2, 0.2),
    });

    const p2 = doc.addPage([595, 842]);
    p2.drawText('Page 2 — Click existing text with Smart Text Edit (E)', {
      x: 50,
      y: 760,
      size: 14,
      font: noto,
    });

    fs.writeFileSync(path.join(OUT_DIR, 'multipage-turkish.pdf'), await doc.save());
  }

  // 2. Rotated pages (0, 90, 180, 270) with CropBox offset
  {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (const angle of [0, 90, 180, 270]) {
      const page = doc.addPage([600, 800]);
      page.setCropBox(24, 24, 552, 752);
      page.setRotation(degrees(angle));
      page.drawText(`Rotation ${angle} deg`, { x: 60, y: 700, size: 18, font });
    }
    fs.writeFileSync(path.join(OUT_DIR, 'rotated-pages.pdf'), await doc.save());
  }

  // 3. Scanned / Image-only PDF
  {
    const doc = await PDFDocument.create();
    const img = await doc.embedPng(SAMPLE_PNG);
    const page = doc.addPage([595, 842]);
    page.drawImage(img, { x: 40, y: 120, width: 515, height: 600 });
    fs.writeFileSync(path.join(OUT_DIR, 'image-only.pdf'), await doc.save());
  }

  // 4. Corrupted PDF
  fs.writeFileSync(path.join(OUT_DIR, 'corrupted.pdf'), '%PDF-1.7\ncorrupted-stream-bytes');

  console.log(`Generated synthetic test PDFs in ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
