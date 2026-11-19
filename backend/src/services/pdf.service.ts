import PDFDocument from 'pdfkit';
import path from 'path';
import { existsSync } from 'fs';
import { readUpload } from './storage.service';
import { indianNumber, rupeesInWords, upiQrDataUri, type DocCompany, type PdfDoc } from './pdf.helpers';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 36;
const CONTENT_W = PAGE_W - M * 2;

// ── palette (hex strings: PDFKit treats numeric arrays as 0–255) ──
const ACCENT = '#2163D9';
const ACCENT_SOFT = '#EDF2FE';
const INK = '#1A212E';
const MUTED = '#6B7587';
const WHITE = '#FFFFFF';
const BORDER = '#DEE6F0';
const PANEL = '#F9FAFC';
const ZEBRA = '#F9FBFE';
const HAIRLINE = '#E8EEF5';

// Unicode fonts so the ₹ sign (and names in Indian scripts) render correctly.
// Falls back to the built-in Helvetica family when the assets are absent.
// The second/third locations cover bundled/serverless builds (Vercel), where the
// compiled file lives somewhere other than backend/dist/services.
const FONT_DIRS = [
  path.join(__dirname, '..', '..', 'assets', 'fonts'),
  path.join(process.cwd(), 'backend', 'assets', 'fonts'),
  path.join(process.cwd(), 'assets', 'fonts'),
];
const FONT_DIR = FONT_DIRS.find((dir) => existsSync(path.join(dir, 'NotoSans-Regular.ttf'))) ?? FONT_DIRS[0];
const FONT_FILES = {
  reg: path.join(FONT_DIR, 'NotoSans-Regular.ttf'),
  bold: path.join(FONT_DIR, 'NotoSans-Bold.ttf'),
  italic: path.join(FONT_DIR, 'NotoSans-Italic.ttf'),
};

function money(v: number | string): string {
  return `₹${indianNumber(v)}`;
}

function fmtDate(d: Date): string {
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

export async function renderDocumentPdf(doc: PdfDoc, company: DocCompany): Promise<Buffer> {
  const pdf = new PDFDocument({
    size: 'A4',
    margins: { top: M, bottom: M, left: M, right: M },
    bufferPages: true,
    info: { Title: `${doc.title} ${doc.number}`, Author: company.name ?? undefined },
  });
  const chunks: Buffer[] = [];
  pdf.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });

  const customFonts = Object.values(FONT_FILES).every((f) => existsSync(f));
  if (customFonts) {
    pdf.registerFont('Body', FONT_FILES.reg);
    pdf.registerFont('BodyBold', FONT_FILES.bold);
    pdf.registerFont('BodyItalic', FONT_FILES.italic);
  }
  const F = {
    reg: customFonts ? 'Body' : 'Helvetica',
    bold: customFonts ? 'BodyBold' : 'Helvetica-Bold',
    italic: customFonts ? 'BodyItalic' : 'Helvetica-Oblique',
  };

  const hidePricing = doc.hidePricing === true;
  const intra = doc.taxType === 'INTRA_STATE';
  const showTaxCols = doc.taxType !== 'NONE' && !hidePricing;

  // Table geometry
  const fixedW = 22 + 46 + 40 + (hidePricing ? 0 : 58 + 42 + (showTaxCols ? 54 : 0) + 68);
  const cols = {
    num: 22,
    // 8pt inner left padding is added when drawing, so trim it here to keep the
    // last column inside the right content edge.
    item: CONTENT_W - fixedW - 8,
    hsn: 46,
    qty: 40,
    rate: 58,
    disc: 42,
    tax: 54,
    amt: 68,
  };

  let y = M;

  // ── Header ──
  const headerTop = y;
  let textX = M;
  if (company.logoPath) {
    try {
      const logo = await readUpload(company.logoPath);
      pdf.image(logo, M, y, { fit: [56, 56] });
      textX = M + 66;
    } catch {
      /* unreadable image: skip logo */
    }
  }

  pdf.font(F.bold).fontSize(16).fill(INK).text(company.name || 'My Company', textX, y, { width: 300 });
  const companyLines = [
    company.address,
    [company.city, company.state, company.pincode].filter(Boolean).join(', '),
    [company.gstin ? `GSTIN: ${company.gstin}` : null, company.pan ? `PAN: ${company.pan}` : null].filter(Boolean).join('   ·   '),
    [company.mobile, company.email, company.website].filter(Boolean).join('   ·   '),
  ].filter(Boolean) as string[];
  pdf.font(F.reg).fontSize(8.2).fill(MUTED);
  let cy = y + 22;
  for (const line of companyLines) {
    pdf.text(line, textX, cy, { width: 320, ellipsis: true, lineBreak: false });
    cy += 11.5;
  }

  // Title badge + document number (right)
  const badgeW = 168;
  const badgeX = PAGE_W - M - badgeW;
  pdf.roundedRect(badgeX, y, badgeW, 28, 4).fill(ACCENT);
  pdf.font(F.bold).fontSize(11).fill(WHITE).text(doc.title, badgeX, y + 9, { width: badgeW, align: 'center', lineBreak: false });
  pdf.font(F.bold).fontSize(11.5).fill(INK).text(doc.number, badgeX, y + 36, { width: badgeW, align: 'right', lineBreak: false });
  pdf.font(F.reg).fontSize(8.2).fill(MUTED).text(`Issued ${fmtDate(doc.date)}`, badgeX, y + 51, { width: badgeW, align: 'right', lineBreak: false });

  y = Math.max(headerTop + 70, cy + 4);
  pdf.lineWidth(1.4).moveTo(M, y).lineTo(M + CONTENT_W, y).stroke(ACCENT_SOFT);
  y += 14;

  // ── Party + details ──
  const detailsW = 196;
  const partyW = CONTENT_W - detailsW - 12;
  const partyLines = [
    doc.party.address,
    [doc.party.gstin ? `GSTIN: ${doc.party.gstin}` : null, doc.party.mobile].filter(Boolean).join('   ·   '),
    doc.party.email,
  ].filter(Boolean) as string[];

  pdf.font(F.bold).fontSize(10.5);
  const nameH = pdf.heightOfString(doc.party.name, { width: partyW - 24 });
  pdf.font(F.reg).fontSize(8.2);
  const partyLinesH = partyLines.reduce((h, l) => h + pdf.heightOfString(l, { width: partyW - 24 }) + 3, 0);

  const metaRows: [string, string][] = [['Date', fmtDate(doc.date)]];
  for (const m of doc.meta ?? []) metaRows.push([m.label, m.value]);
  if (doc.placeOfSupply) metaRows.push(['Place of Supply', doc.placeOfSupply]);
  if (doc.reference) metaRows.push(['Reference', doc.reference]);

  const detailsH = 24 + metaRows.length * 14 + 8;
  const boxH = Math.max(82, 24 + nameH + 4 + partyLinesH + 10, detailsH);

  pdf.roundedRect(M, y, partyW, boxH, 5).lineWidth(0.8).stroke(BORDER);
  pdf.font(F.bold).fontSize(7).fill(ACCENT).text(doc.partyLabel.toUpperCase(), M + 12, y + 10, { lineBreak: false });
  pdf.font(F.bold).fontSize(10.5).fill(INK).text(doc.party.name, M + 12, y + 22, { width: partyW - 24 });
  pdf.font(F.reg).fontSize(8.2).fill(MUTED);
  let py = y + 24 + nameH + 3;
  for (const line of partyLines) {
    pdf.text(line, M + 12, py, { width: partyW - 24, lineBreak: false, ellipsis: true });
    py += pdf.heightOfString(line, { width: partyW - 24 }) + 3;
  }

  const dx = M + partyW + 12;
  pdf.roundedRect(dx, y, detailsW, boxH, 5).fillAndStroke(PANEL, BORDER);
  pdf.font(F.bold).fontSize(7).fill(ACCENT).text('DOCUMENT DETAILS', dx + 10, y + 10, { lineBreak: false });
  let my = y + 24;
  for (const [label, value] of metaRows) {
    pdf.font(F.reg).fontSize(7.6).fill(MUTED).text(label, dx + 10, my, { width: detailsW - 20, lineBreak: false });
    pdf.font(F.bold).fontSize(7.9).fill(INK).text(value, dx + 10, my, { width: detailsW - 20, align: 'right', lineBreak: false, ellipsis: true });
    my += 14;
  }

  y += boxH + 14;

  // ── Items table ──
  const drawTableHead = () => {
    pdf.rect(M, y, CONTENT_W, 24).fill(ACCENT);
    pdf.font(F.bold).fontSize(7.2).fill(WHITE);
    let x = M + 8;
    pdf.text('#', x, y + 8.5, { lineBreak: false });
    pdf.text('ITEM & DESCRIPTION', (x += cols.num), y + 8.5, { width: cols.item - 6, lineBreak: false });
    pdf.text('HSN/SAC', (x += cols.item), y + 8.5, { width: cols.hsn, lineBreak: false });
    pdf.text('QTY', (x += cols.hsn), y + 8.5, { width: cols.qty - 4, align: 'right', lineBreak: false });
    if (!hidePricing) {
      pdf.text('RATE', (x += cols.qty), y + 8.5, { width: cols.rate - 4, align: 'right', lineBreak: false });
      pdf.text('DISC', (x += cols.rate), y + 8.5, { width: cols.disc - 4, align: 'right', lineBreak: false });
      if (showTaxCols) {
        pdf.text(intra ? 'CGST+SGST' : 'IGST', (x += cols.disc), y + 8.5, { width: cols.tax - 4, align: 'right', lineBreak: false });
        pdf.text('AMOUNT', (x += cols.tax), y + 8.5, { width: cols.amt - 4, align: 'right', lineBreak: false });
      } else {
        pdf.text('AMOUNT', (x += cols.disc), y + 8.5, { width: cols.amt - 4, align: 'right', lineBreak: false });
      }
    }
    y += 24;
  };

  const drawContinuationHeader = () => {
    pdf.font(F.bold).fontSize(9).fill(INK).text(company.name || 'My Company', M, y, { lineBreak: false });
    pdf.font(F.reg).fontSize(8).fill(MUTED).text(`${doc.title} · ${doc.number}`, M, y + 0.5, { width: CONTENT_W, align: 'right', lineBreak: false });
    y += 16;
    pdf.lineWidth(0.8).moveTo(M, y).lineTo(M + CONTENT_W, y).stroke(BORDER);
    y += 10;
  };

  const newPageIfNeeded = (needed: number, withTableHead = true) => {
    if (y + needed > PAGE_H - M - 56) {
      pdf.addPage();
      y = M;
      drawContinuationHeader();
      if (withTableHead) drawTableHead();
      return true;
    }
    return false;
  };

  drawTableHead();

  doc.items.forEach((it, idx) => {
    const itemW = cols.item - 8;
    pdf.font(F.bold).fontSize(8.3);
    const nameH2 = pdf.heightOfString(it.name, { width: itemW });
    let descH = 0;
    if (it.description) {
      pdf.font(F.reg).fontSize(7.3);
      descH = pdf.heightOfString(it.description, { width: itemW });
    }
    const rowH = Math.max(27, 8 + nameH2 + (it.description ? descH + 2 : 0) + 8);

    newPageIfNeeded(rowH);

    if (idx % 2 === 1) pdf.rect(M, y, CONTENT_W, rowH).fill(ZEBRA);

    let x = M + 8;
    const rowY = y + 8;
    pdf.font(F.reg).fontSize(8).fill(MUTED);
    pdf.text(String(idx + 1), x, rowY, { lineBreak: false });

    pdf.font(F.bold).fontSize(8.3).fill(INK);
    pdf.text(it.name, (x += cols.num), rowY, { width: itemW, lineBreak: false });
    if (it.description) {
      pdf.font(F.reg).fontSize(7.3).fill(MUTED);
      pdf.text(it.description, x, rowY + nameH2 + 2, { width: itemW, lineBreak: false });
    }

    pdf.font(F.reg).fontSize(8).fill(INK);
    pdf.text(it.hsnSac ?? '—', (x += cols.item), rowY, { width: cols.hsn, lineBreak: false });
    pdf.text(`${Number(it.quantity)} ${it.unit ?? ''}`.trim(), (x += cols.hsn), rowY, { width: cols.qty - 4, align: 'right', lineBreak: false });
    if (!hidePricing) {
      pdf.text(money(it.rate), (x += cols.qty), rowY, { width: cols.rate - 4, align: 'right', lineBreak: false });
      const disc = Number(it.discountAmt);
      pdf.text(disc > 0 ? money(disc) : '—', (x += cols.rate), rowY, { width: cols.disc - 4, align: 'right', lineBreak: false });
      if (showTaxCols) {
        const taxText = intra ? `${money(it.cgst)} + ${money(it.sgst)}` : money(it.igst);
        pdf.text(taxText, (x += cols.disc), rowY, { width: cols.tax - 4, align: 'right', lineBreak: false });
        pdf.font(F.bold).text(money(it.total), (x += cols.tax), rowY, { width: cols.amt - 4, align: 'right', lineBreak: false });
      } else {
        pdf.font(F.bold).text(money(it.total), (x += cols.disc), rowY, { width: cols.amt - 4, align: 'right', lineBreak: false });
      }
    }

    y += rowH;
    pdf.lineWidth(0.5).moveTo(M, y).lineTo(M + CONTENT_W, y).stroke(HAIRLINE);
  });
  y += 12;

  // ── Totals ──
  if (!hidePricing) {
    const rows: [string, string][] = [
      ['Subtotal', money(doc.subtotal)],
      ...(Number(doc.discountTotal) > 0 ? [['Discount', `− ${money(doc.discountTotal)}`] as [string, string]] : []),
      ['Taxable Value', money(doc.taxableTotal)],
      ...(showTaxCols && intra ? [['CGST', money(doc.cgstTotal)] as [string, string], ['SGST', money(doc.sgstTotal)] as [string, string]] : []),
      ...(showTaxCols && !intra ? [['IGST', money(doc.igstTotal)] as [string, string]] : []),
      ...(Number(doc.freight) > 0 ? [['Freight & Other Charges', money(doc.freight)] as [string, string]] : []),
      ...(Number(doc.roundOff) !== 0 ? [['Round Off', money(doc.roundOff)] as [string, string]] : []),
    ];

    const panelW = 258;
    const panelX = M + CONTENT_W - panelW;
    const panelH = 12 + rows.length * 15 + 10 + 28 + 8;

    pdf.font(F.italic).fontSize(8).fill(INK);
    const words = rupeesInWords(Number(doc.grandTotal));
    const wordsH = pdf.heightOfString(words, { width: CONTENT_W - panelW - 24 });

    // Totals may start a fresh page: no table header there, it has no rows.
    newPageIfNeeded(Math.max(panelH, wordsH + 34) + 16, false);

    // Amount in words (left of the totals panel)
    pdf.font(F.bold).fontSize(7).fill(ACCENT).text('AMOUNT IN WORDS', M, y + 2, { lineBreak: false });
    pdf.font(F.italic).fontSize(8).fill(INK).text(words, M, y + 14, { width: CONTENT_W - panelW - 24 });

    // Totals panel
    pdf.roundedRect(panelX, y, panelW, panelH, 6).fillAndStroke(PANEL, BORDER);
    let ty = y + 12;
    for (const [label, value] of rows) {
      pdf.font(F.reg).fontSize(8.2).fill(MUTED).text(label, panelX + 14, ty, { width: panelW - 130, lineBreak: false });
      pdf.font(F.bold).fontSize(8.2).fill(INK).text(value, panelX + panelW - 124, ty, { width: 110, align: 'right', lineBreak: false });
      ty += 15;
    }
    pdf.lineWidth(0.7).moveTo(panelX + 14, ty - 1).lineTo(panelX + panelW - 14, ty - 1).stroke(BORDER);
    ty += 6;
    pdf.roundedRect(panelX, ty, panelW, 28, 4).fill(ACCENT);
    pdf.font(F.bold).fontSize(9).fill(WHITE).text('GRAND TOTAL', panelX + 14, ty + 9, { lineBreak: false });
    pdf.font(F.bold).fontSize(11).fill(WHITE).text(money(doc.grandTotal), panelX + panelW - 124, ty + 8, { width: 110, align: 'right', lineBreak: false });

    y += Math.max(panelH, wordsH + 34) + 18;
  }

  // ── Bank / notes / terms ──
  const bankLines = [
    company.bankName ? `Bank: ${company.bankName}` : null,
    company.accountHolder ? `A/c Holder: ${company.accountHolder}` : null,
    company.accountNumber ? `A/c No: ${company.accountNumber}` : null,
    company.ifsc ? `IFSC: ${company.ifsc}` : null,
    company.upiId ? `UPI: ${company.upiId}` : null,
  ].filter(Boolean) as string[];

  const terms = doc.terms || company.termsConditions;
  const leftW = 300;
  const rightX = M + leftW + 20;
  const rightW = CONTENT_W - leftW - 20;

  pdf.font(F.reg).fontSize(7.4);
  const notesH = doc.notes ? pdf.heightOfString(doc.notes, { width: leftW }) : 0;
  const termsH = terms ? pdf.heightOfString(terms, { width: rightW }) : 0;
  const leftH = (bankLines.length ? 14 + bankLines.length * 11 : 0) + (doc.notes ? 16 + notesH : 0);
  const rightH = terms ? 14 + termsH : 0;
  const qrSpace = company.upiId && (doc.title === 'TAX INVOICE' || doc.title === 'PAYMENT RECEIPT') ? 74 : 0;

  // Keep the closing block and signature together on one page.
  if (y + Math.max(leftH, rightH) + qrSpace + 96 > PAGE_H - M - 46) {
    pdf.addPage();
    y = M;
    drawContinuationHeader();
  }

  const blockTop = y;
  let leftY = blockTop;

  if (bankLines.length) {
    pdf.font(F.bold).fontSize(7.4).fill(ACCENT).text('BANK & PAYMENT DETAILS', M, leftY, { lineBreak: false });
    leftY += 14;
    pdf.font(F.reg).fontSize(8).fill(INK);
    for (const line of bankLines) {
      pdf.text(line, M, leftY, { lineBreak: false });
      leftY += 11;
    }
    leftY += 4;
  }

  if (doc.notes) {
    pdf.font(F.bold).fontSize(7.4).fill(ACCENT).text('NOTES', M, leftY, { lineBreak: false });
    leftY += 13;
    pdf.font(F.reg).fontSize(7.6).fill(MUTED).text(doc.notes, M, leftY, { width: leftW });
    leftY += notesH + 8;
  }

  if (terms) {
    pdf.font(F.bold).fontSize(7.4).fill(ACCENT).text('TERMS & CONDITIONS', rightX, blockTop, { width: rightW, lineBreak: false });
    pdf.font(F.reg).fontSize(7.3).fill(MUTED).text(terms, rightX, blockTop + 14, { width: rightW });
  }

  let blockBottom = Math.max(leftY, blockTop + rightH);

  // UPI QR — content-sized, never overlapping the signature block.
  if (qrSpace) {
    try {
      const dataUri = await upiQrDataUri(company.upiId!, company.name || 'Payee', Number(doc.grandTotal));
      const qrBuf = Buffer.from(dataUri.split(',')[1], 'base64');
      pdf.image(qrBuf, M, leftY, { width: 58 });
      pdf.font(F.reg).fontSize(6.8).fill(MUTED).text('Scan to pay via UPI', M, leftY + 62, { width: 80 });
      blockBottom = Math.max(blockBottom, leftY + 76);
    } catch {
      /* QR generation failed: skip */
    }
  }

  // Signature block, right aligned and anchored near the page bottom when space allows.
  const sigW = 172;
  const sigX = M + CONTENT_W - sigW;
  const sigTop = Math.min(Math.max(blockBottom + 16, PAGE_H - M - 62), PAGE_H - M - 64);

  pdf.font(F.bold).fontSize(8.5).fill(INK).text(`For ${company.name || 'My Company'}`, sigX, sigTop, { width: sigW, align: 'center', lineBreak: false });
  if (company.signaturePath) {
    try {
      const signature = await readUpload(company.signaturePath);
      pdf.image(signature, sigX + 16, sigTop + 12, { fit: [sigW - 32, 32] });
    } catch {
      /* skip unreadable signature */
    }
  }
  pdf.lineWidth(0.7).moveTo(sigX, sigTop + 46).lineTo(sigX + sigW, sigTop + 46).stroke(BORDER);
  pdf.font(F.reg).fontSize(7.6).fill(MUTED).text('Authorized Signatory', sigX, sigTop + 50, { width: sigW, align: 'center', lineBreak: false });

  // ── Footer ──
  // Zero the bottom margin while writing below the content box, otherwise
  // PDFKit treats the footer as overflow and silently appends a blank page.
  const range = pdf.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    pdf.switchToPage(i);
    const savedBottom = pdf.page.margins.bottom;
    pdf.page.margins.bottom = 0;
    pdf.lineWidth(0.6).moveTo(M, PAGE_H - 30).lineTo(M + CONTENT_W, PAGE_H - 30).stroke(HAIRLINE);
    pdf.font(F.reg).fontSize(7).fill(MUTED);
    pdf.text(`Generated on ${fmtDate(new Date())}`, M, PAGE_H - 24, { lineBreak: false });
    pdf.text(`Page ${i - range.start + 1} of ${range.count}`, M, PAGE_H - 24, { width: CONTENT_W, align: 'right', lineBreak: false });
    pdf.page.margins.bottom = savedBottom;
  }

  pdf.end();
  return done;
}
