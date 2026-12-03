import fs from "fs";
import path from "path";
import sharp from "sharp";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";

// Shared page layout for the SIAGA report PDFs, following the sparta-engineering report format
// (sparta-engineering/lib/reports/pdf-generator.ts): company header, two-column metadata box,
// dark-header tables, two-column photo grid, three-level signature box, page footer.

export type Pair = [label: string, value: string];

export type ReportPdfSection =
  | { kind: "fields"; title: string; rows: Pair[] }
  | { kind: "table"; title: string; headers: string[]; widths: number[]; rows: string[][]; emptyText?: string }
  | { kind: "text"; title: string; lines: string[]; tone?: "normal" | "warning" };

export interface ReportPdfPhoto {
  /** null when the file could not be read; the grid then shows a placeholder with `failReason`. */
  buffer: Buffer | null;
  label?: string;
  subtitle?: string;
  failReason?: string;
}

export interface ReportPdfSignature {
  heading: string;
  roleLabel: string;
  name: string | null;
  date: string | null;
  decision?: string | null;
}

export interface ReportPdfModel {
  title: string;
  statusLine: string;
  statusTone: "final" | "progress" | "neutral";
  meta: { left: Pair[]; right: Pair[] };
  sections: ReportPdfSection[];
  photosTitle?: string;
  photos?: ReportPdfPhoto[];
  /** Existing store photos (STORE PHOTOS archive); null or absent for DC/facility reports. */
  existingPhotos?: { title: string; photos: ReportPdfPhoto[]; emptyText: string } | null;
  signatures?: ReportPdfSignature[];
  footerNote?: string;
  printedAt?: Date;
}

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 36;
const CONTENT_W = PAGE_W - MARGIN * 2;
const CONTENT_TOP = PAGE_H - 106;
const CONTENT_BOTTOM = 52;

const INK = rgb(0.08, 0.1, 0.15);
const LABEL = rgb(0.2, 0.25, 0.3);
const MUTED = rgb(0.4, 0.45, 0.5);
const BORDER = rgb(0.8, 0.83, 0.87);
const HEADER_FILL = rgb(0.07, 0.23, 0.43);
const BOX_FILL = rgb(0.98, 0.98, 0.99);
const GREEN = rgb(0.1, 0.5, 0.2);
const AMBER = rgb(0.85, 0.45, 0.05);
const WARNING = rgb(0.7, 0.18, 0.1);

const PHOTO_BOX_H = 170;
const PHOTO_LIMIT = 30;

/** Replace characters the standard Helvetica (WinAnsi) font cannot encode, keeping line breaks. */
export function toPdfSafeText(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[^\n\x20-\x7E\xA0-\xFF–—‘’“”•…€]/gu, "?");
}

type MeasureFont = { widthOfTextAtSize(text: string, size: number): number };

/** Word-wrap free text to the given width; very long words are split by character. */
export function wrapPdfText(value: string, font: MeasureFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  const fits = (text: string) => font.widthOfTextAtSize(text, size) <= maxWidth;
  for (const paragraph of toPdfSafeText(value).split("\n")) {
    let line = "";
    for (const word of paragraph.split(/ +/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      let rest = word;
      while (!fits(rest)) {
        let cut = rest.length - 1;
        while (cut > 1 && !fits(rest.slice(0, cut))) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  while (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return lines;
}

function fitOneLine(value: string, font: MeasureFont, size: number, maxWidth: number): string {
  const safe = toPdfSafeText(value).replace(/\n/g, " ");
  if (font.widthOfTextAtSize(safe, size) <= maxWidth) return safe;
  let cut = safe.length;
  while (cut > 1 && font.widthOfTextAtSize(safe.slice(0, cut) + "...", size) > maxWidth) cut--;
  return safe.slice(0, cut) + "...";
}

export function formatPrintTimeWib(date: Date): string {
  return (
    date.toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) + " WIB"
  );
}

let logoBytes: Buffer | null | undefined;
function readLogo(): Buffer | null {
  if (logoBytes === undefined) {
    try {
      logoBytes = fs.readFileSync(path.join(process.cwd(), "public/icons/icon-192x192.png"));
    } catch {
      logoBytes = null;
    }
  }
  return logoBytes;
}

async function toJpeg(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer, { failOn: "none" })
    .rotate()
    .flatten({ background: "#ffffff" })
    .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 78 })
    .toBuffer();
}

export async function renderReportPdf(model: ReportPdfModel): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const printedAt = model.printedAt ?? new Date();

  let logo: PDFImage | null = null;
  const logoSource = readLogo();
  if (logoSource) logo = await doc.embedPng(logoSource).catch(() => null);

  const text = (p: PDFPage, value: string, x: number, y: number, size: number, font: PDFFont = regular, color: RGB = INK) =>
    p.drawText(toPdfSafeText(value).replace(/\n/g, " "), { x, y, size, font, color });

  const drawHeader = (p: PDFPage) => {
    text(p, "PT Sumber Alfaria Trijaya Tbk", MARGIN, PAGE_H - 28, 9, bold);
    text(p, "Division : Property & Development", MARGIN, PAGE_H - 40, 7.5, regular, LABEL);
    text(p, "Department : Building & Maintenance", MARGIN, PAGE_H - 50, 7.5, regular, LABEL);
    if (logo) p.drawImage(logo, { x: PAGE_W - MARGIN - 28, y: PAGE_H - 53, width: 28, height: 28 });

    const statusColor = model.statusTone === "final" ? GREEN : model.statusTone === "progress" ? AMBER : LABEL;
    const status = fitOneLine(model.statusLine, bold, 7.5, CONTENT_W);
    text(p, status, (PAGE_W - bold.widthOfTextAtSize(status, 7.5)) / 2, PAGE_H - 68, 7.5, bold, statusColor);
    const title = fitOneLine(model.title.toUpperCase(), bold, 10.5, CONTENT_W);
    text(p, title, (PAGE_W - bold.widthOfTextAtSize(title, 10.5)) / 2, PAGE_H - 82, 10.5, bold);

    p.drawLine({ start: { x: MARGIN, y: PAGE_H - 94 }, end: { x: PAGE_W - MARGIN, y: PAGE_H - 94 }, thickness: 1, color: BORDER });
  };

  let page = doc.addPage([PAGE_W, PAGE_H]);
  drawHeader(page);
  let y = CONTENT_TOP;

  const ensureSpace = (height: number) => {
    if (y - height >= CONTENT_BOTTOM) return;
    page = doc.addPage([PAGE_W, PAGE_H]);
    drawHeader(page);
    y = CONTENT_TOP;
  };

  const sectionBar = (title: string) => {
    ensureSpace(34);
    page.drawRectangle({ x: MARGIN, y: y - 16, width: CONTENT_W, height: 16, color: HEADER_FILL });
    text(page, fitOneLine(title.toUpperCase(), bold, 7.5, CONTENT_W - 16), MARGIN + 8, y - 11, 7.5, bold, rgb(1, 1, 1));
    y -= 16;
  };

  // Metadata box: two label/value columns.
  {
    const rows = Math.max(model.meta.left.length, model.meta.right.length, 1);
    const boxH = rows * 12 + 8;
    page.drawRectangle({ x: MARGIN, y: y - boxH, width: CONTENT_W, height: boxH, borderColor: rgb(0.85, 0.88, 0.92), borderWidth: 0.8, color: BOX_FILL });
    const half = CONTENT_W / 2;
    const columns: Array<[Pair[], number]> = [
      [model.meta.left, MARGIN + 8],
      [model.meta.right, MARGIN + half + 4],
    ];
    for (const [pairs, x] of columns) {
      pairs.forEach(([label, value], i) => {
        const rowY = y - 14 - i * 12;
        text(page, label, x, rowY, 7.5, bold, LABEL);
        text(page, ": " + fitOneLine(value || "-", regular, 7.5, half - 92), x + 72, rowY, 7.5);
      });
    }
    y -= boxH + 12;
  }

  for (const section of model.sections) {
    sectionBar(section.title);

    if (section.kind === "fields") {
      const labelW = 130;
      const valueW = CONTENT_W - labelW - 16;
      for (const [label, value] of section.rows) {
        const lines = wrapPdfText(value || "-", regular, 7.5, valueW);
        const rowH = lines.length * 10 + 6;
        ensureSpace(rowH);
        page.drawRectangle({ x: MARGIN, y: y - rowH, width: CONTENT_W, height: rowH, borderColor: BORDER, borderWidth: 0.5 });
        text(page, fitOneLine(label, bold, 7.5, labelW - 8), MARGIN + 8, y - 11, 7.5, bold, LABEL);
        lines.forEach((line, i) => text(page, line, MARGIN + labelW + 8, y - 11 - i * 10, 7.5));
        y -= rowH;
      }
    } else if (section.kind === "table") {
      const totalWeight = section.widths.reduce((a, b) => a + b, 0) || 1;
      const colW = section.widths.map((w) => (w / totalWeight) * CONTENT_W);
      const drawTableHeader = () => {
        page.drawRectangle({ x: MARGIN, y: y - 16, width: CONTENT_W, height: 16, color: rgb(0.88, 0.91, 0.95) });
        let x = MARGIN;
        section.headers.forEach((h, i) => {
          text(page, fitOneLine(h.toUpperCase(), bold, 6.8, colW[i] - 8), x + 4, y - 11, 6.8, bold, LABEL);
          x += colW[i];
        });
        y -= 16;
      };
      ensureSpace(32);
      drawTableHeader();
      if (section.rows.length === 0) {
        ensureSpace(18);
        text(page, section.emptyText || "Belum ada data.", MARGIN + 8, y - 12, 7.5, regular, MUTED);
        y -= 18;
      }
      for (const row of section.rows) {
        const cells = row.map((cell, i) => wrapPdfText(cell || "-", regular, 7, colW[i] - 8));
        const rowH = Math.max(...cells.map((c) => c.length)) * 9 + 6;
        if (y - rowH < CONTENT_BOTTOM) {
          ensureSpace(rowH + 16);
          drawTableHeader();
        }
        page.drawRectangle({ x: MARGIN, y: y - rowH, width: CONTENT_W, height: rowH, borderColor: BORDER, borderWidth: 0.5 });
        let x = MARGIN;
        cells.forEach((lines, i) => {
          lines.forEach((line, j) => text(page, line, x + 4, y - 10 - j * 9, 7));
          x += colW[i];
        });
        y -= rowH;
      }
    } else {
      const color = section.tone === "warning" ? WARNING : INK;
      const font = section.tone === "warning" ? bold : regular;
      for (const line of section.lines.flatMap((l) => wrapPdfText(l, font, 7.5, CONTENT_W - 16))) {
        ensureSpace(11);
        text(page, line, MARGIN + 8, y - 11, 7.5, font, color);
        y -= 11;
      }
      y -= 4;
    }
    y -= 10;
  }

  const drawPhotoGrid = async (title: string, photos: ReportPdfPhoto[]) => {
    sectionBar(title);
    y -= 6;
    const gap = 12;
    const cellW = (CONTENT_W - gap) / 2;
    const captionLines = (photo: ReportPdfPhoto) => ({
      label: wrapPdfText(photo.label || "Foto", bold, 7, cellW).slice(0, 2),
      subtitle: photo.subtitle ? wrapPdfText(photo.subtitle, regular, 6.5, cellW).slice(0, 2) : [],
    });

    for (let i = 0; i < photos.length; i += 2) {
      const pair = photos.slice(i, i + 2);
      const captions = pair.map(captionLines);
      const captionH = Math.max(...captions.map((c) => c.label.length * 9 + c.subtitle.length * 8));
      const rowH = PHOTO_BOX_H + 6 + captionH + 10;
      ensureSpace(rowH);

      for (let j = 0; j < pair.length; j++) {
        const photo = pair[j];
        const x = MARGIN + j * (cellW + gap);
        const boxY = y - PHOTO_BOX_H;
        page.drawRectangle({ x, y: boxY, width: cellW, height: PHOTO_BOX_H, borderColor: BORDER, borderWidth: 0.8, color: rgb(0.96, 0.97, 0.98) });

        let image: PDFImage | null = null;
        let reason = photo.failReason || "Foto tidak dapat dibaca";
        if (photo.buffer) {
          try {
            image = await doc.embedJpg(await toJpeg(photo.buffer));
          } catch {
            reason = "Format foto tidak dapat diproses";
          }
        }
        if (image) {
          const scale = Math.min((cellW - 8) / image.width, (PHOTO_BOX_H - 8) / image.height);
          const w = image.width * scale;
          const h = image.height * scale;
          page.drawImage(image, { x: x + (cellW - w) / 2, y: boxY + (PHOTO_BOX_H - h) / 2, width: w, height: h });
        } else {
          const msg = fitOneLine(`[ ${reason} ]`, regular, 7.5, cellW - 16);
          text(page, msg, x + (cellW - regular.widthOfTextAtSize(msg, 7.5)) / 2, boxY + PHOTO_BOX_H / 2 - 3, 7.5, regular, MUTED);
        }

        let capY = boxY - 10;
        for (const line of captions[j].label) {
          text(page, line, x, capY, 7, bold);
          capY -= 9;
        }
        for (const line of captions[j].subtitle) {
          text(page, line, x, capY, 6.5, regular, MUTED);
          capY -= 8;
        }
      }
      y -= rowH;
    }
    y -= 6;
  };

  // Existing store photos are general documentation of the store, shown apart from the incident photos.
  if (model.existingPhotos) {
    const existing = model.existingPhotos;
    if (existing.photos.length > 0) {
      await drawPhotoGrid(existing.title, existing.photos.slice(0, PHOTO_LIMIT));
    } else {
      sectionBar(existing.title);
      ensureSpace(18);
      text(page, existing.emptyText, MARGIN + 8, y - 12, 7.5, regular, MUTED);
      y -= 28;
    }
  }

  const photos = (model.photos ?? []).slice(0, PHOTO_LIMIT);
  if (photos.length > 0) await drawPhotoGrid(model.photosTitle || "Bukti Foto Dokumentasi", photos);

  if (model.signatures && model.signatures.length > 0) {
    const sigH = 86;
    ensureSpace(sigH + 20);
    y -= 6;
    const colW = CONTENT_W / model.signatures.length;
    page.drawRectangle({ x: MARGIN, y: y - sigH, width: CONTENT_W, height: sigH, borderColor: BORDER, borderWidth: 0.8, color: rgb(1, 1, 1) });
    page.drawLine({ start: { x: MARGIN, y: y - 30 }, end: { x: PAGE_W - MARGIN, y: y - 30 }, thickness: 0.8, color: BORDER });
    model.signatures.forEach((sig, i) => {
      const x = MARGIN + i * colW;
      if (i > 0) page.drawLine({ start: { x, y }, end: { x, y: y - sigH }, thickness: 0.8, color: BORDER });
      text(page, sig.heading, x + 8, y - 11, 7, bold);
      text(page, fitOneLine(sig.roleLabel, regular, 6.5, colW - 16), x + 8, y - 23, 6.5, regular, MUTED);
      if (sig.name) {
        if (sig.decision) text(page, fitOneLine(sig.decision, bold, 7, colW - 16), x + 8, y - 44, 7, bold, GREEN);
        text(page, fitOneLine(sig.name, bold, 7.5, colW - 16), x + 8, y - 64, 7.5, bold);
        text(page, fitOneLine(sig.date || "-", regular, 6.5, colW - 16), x + 8, y - 76, 6.5, regular, MUTED);
      } else {
        text(page, "( Belum tercatat )", x + 8, y - 64, 7, regular, MUTED);
      }
    });
    y -= sigH;
  }

  const pages = doc.getPages();
  const printed = `Dicetak ${formatPrintTimeWib(printedAt)}`;
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: MARGIN, y: 40 }, end: { x: PAGE_W - MARGIN, y: 40 }, thickness: 0.5, color: BORDER });
    if (model.footerNote) text(p, fitOneLine(model.footerNote, regular, 6.5, CONTENT_W - 90), MARGIN, 28, 6.5, regular, MUTED);
    text(p, printed, MARGIN, 18, 6.5, regular, MUTED);
    const pageLabel = `Halaman ${i + 1} dari ${pages.length}`;
    text(p, pageLabel, PAGE_W - MARGIN - regular.widthOfTextAtSize(pageLabel, 6.5), 18, 6.5, regular, MUTED);
  });

  return Buffer.from(await doc.save());
}
