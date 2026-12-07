import PDFDocument from 'pdfkit';
import path from 'path';
import { existsSync } from 'fs';
import { readUpload } from './storage.service';
import { indianNumber, qrDataUri, rupeesInWords, upiQrDataUri, type DocCompany, type PdfDoc } from './pdf.helpers';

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
  hindi: path.join(FONT_DIR, 'NotoSansDevanagari-Regular.ttf'),
  hindiBold: path.join(FONT_DIR, 'NotoSansDevanagari-Bold.ttf'),
};

function money(v: number | string): string {
  return `₹${indianNumber(v)}`;
}

function fmtDate(d: Date, locale = 'en-IN'): string {
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

const EN = {
  documentDetails: 'DOCUMENT DETAILS',
  date: 'Date',
  validUntil: 'Valid Until',
  placeOfSupply: 'Place of Supply',
  reference: 'Reference',
  subject: 'Subject',
  project: 'Project',
  quotationFor: 'QUOTATION FOR',
  billTo: 'BILL TO',
  itemDescription: 'ITEM & DESCRIPTION',
  hsn: 'HSN/SAC',
  qty: 'QTY',
  rate: 'RATE',
  disc: 'DISC',
  amount: 'AMOUNT',
  subtotal: 'Subtotal',
  discount: 'Discount',
  overallDiscount: 'Overall Discount',
  taxable: 'Taxable Value',
  cgst: 'CGST',
  sgst: 'SGST',
  igst: 'IGST',
  freight: 'Freight & Other Charges',
  roundOff: 'Round Off',
  grandTotal: 'GRAND TOTAL',
  amountInWords: 'AMOUNT IN WORDS',
  bank: 'BANK & PAYMENT DETAILS',
  notes: 'NOTES',
  terms: 'TERMS & CONDITIONS',
  payment: 'PAYMENT TERMS',
  delivery: 'DELIVERY TIMELINE',
  warranty: 'WARRANTY',
  instructions: 'ADDITIONAL INSTRUCTIONS',
  signatory: 'Authorized Signatory',
  generatedOn: 'Generated on',
  page: 'Page',
  of: 'of',
  optional: 'Optional',
  scanToPay: 'Scan to pay via UPI',
  scanToView: 'Scan to view / share',
  forCompany: 'For',
};

const HI: typeof EN = {
  documentDetails: 'दस्तावेज़ विवरण',
  date: 'दिनांक',
  validUntil: 'वैधता तिथि',
  placeOfSupply: 'आपूर्ति स्थान',
  reference: 'संदर्भ',
  subject: 'विषय',
  project: 'प्रोजेक्ट',
  quotationFor: 'कोटेशन प्राप्तकर्ता',
  billTo: 'बिल प्राप्तकर्ता',
  itemDescription: 'वस्तु एवं विवरण',
  hsn: 'HSN/SAC',
  qty: 'मात्रा',
  rate: 'दर',
  disc: 'छूट',
  amount: 'राशि',
  subtotal: 'उप-योग',
  discount: 'छूट',
  overallDiscount: 'कुल छूट',
  taxable: 'कर योग्य मूल्य',
  cgst: 'CGST',
  sgst: 'SGST',
  igst: 'IGST',
  freight: 'भाड़ा एवं अन्य शुल्क',
  roundOff: 'राउंड ऑफ',
  grandTotal: 'कुल योग',
  amountInWords: 'राशि शब्दों में',
  bank: 'बैंक एवं भुगतान विवरण',
  notes: 'नोट्स',
  terms: 'नियम एवं शर्तें',
  payment: 'भुगतान शर्तें',
  delivery: 'डिलीवरी समय',
  warranty: 'वारंटी',
  instructions: 'अतिरिक्त निर्देश',
  signatory: 'अधिकृत हस्ताक्षरकर्ता',
  generatedOn: 'जनरेट किया गया',
  page: 'पृष्ठ',
  of: 'का',
  optional: 'वैकल्पिक',
  scanToPay: 'UPI से भुगतान करने के लिए स्कैन करें',
  scanToView: 'देखने / साझा करने के लिए स्कैन करें',
  forCompany: 'के लिए',
};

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

  const customFonts = Object.values(FONT_FILES).slice(0, 3).every((f) => existsSync(f));
  if (customFonts) {
    pdf.registerFont('Body', FONT_FILES.reg);
    pdf.registerFont('BodyBold', FONT_FILES.bold);
    pdf.registerFont('BodyItalic', FONT_FILES.italic);
  }
  const devAvailable = existsSync(FONT_FILES.hindi) && existsSync(FONT_FILES.hindiBold);
  if (devAvailable) {
    pdf.registerFont('Hindi', FONT_FILES.hindi);
    pdf.registerFont('HindiBold', FONT_FILES.hindiBold);
  }
  const useHindi = doc.language === 'HI' && devAvailable;
  const T = useHindi ? HI : EN;

  const F = {
    reg: customFonts ? 'Body' : 'Helvetica',
    bold: customFonts ? 'BodyBold' : 'Helvetica-Bold',
    italic: customFonts ? 'BodyItalic' : 'Helvetica-Oblique',
    label: useHindi ? 'HindiBold' : customFonts ? 'BodyBold' : 'Helvetica-Bold',
    text: useHindi ? 'Hindi' : customFonts ? 'Body' : 'Helvetica',
  };

  // Branding + template variants. The accent is business-configurable.
  const accent = /^#[0-9a-fA-F]{6}$/.test(String(company.brandColor ?? '')) ? String(company.brandColor) : ACCENT;
  const template = doc.template === 'modern' || doc.template === 'minimal' ? doc.template : 'classic';
  const accentSoft = template === 'minimal' ? WHITE : ACCENT_SOFT;
  const tableHeadBg = template === 'minimal' ? PANEL : accent;
  const tableHeadFg = template === 'minimal' ? accent : WHITE;
  const zebra = template === 'minimal' ? WHITE : ZEBRA;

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
  const logoPosition = company.logoPosition === 'center' || company.logoPosition === 'right' ? company.logoPosition : 'left';
  let logoBuf: Buffer | null = null;
  if (company.logoPath) {
    try {
      logoBuf = await readUpload(company.logoPath);
    } catch {
      /* unreadable image: skip logo */
    }
  }

  const badgeW = 168;
  const badgeX = PAGE_W - M - badgeW;
  const badgeY = logoPosition === 'right' && logoBuf ? y + 62 : y;

  let textX = M;
  let headerExtra = 0;
  if (logoBuf) {
    if (logoPosition === 'left') {
      pdf.image(logoBuf, M, y, { fit: [56, 56] });
      textX = M + 66;
    } else if (logoPosition === 'right') {
      pdf.image(logoBuf, PAGE_W - M - 56, y, { fit: [56, 56] });
    } else {
      pdf.image(logoBuf, M + (CONTENT_W - 56) / 2, y, { fit: [56, 56] });
      headerExtra = 62;
    }
  }

  const companyTop = y + headerExtra;
  pdf.font(F.bold).fontSize(16).fill(INK).text(company.name || 'My Company', textX, companyTop, { width: 300 });
  const companyLines = [
    company.address,
    [company.city, company.state, company.pincode].filter(Boolean).join(', '),
    [
      company.showGst !== false && company.gstin ? `GSTIN: ${company.gstin}` : null,
      company.showGst !== false && company.pan ? `PAN: ${company.pan}` : null,
    ].filter(Boolean).join('   ·   '),
    [company.mobile, company.email, company.website].filter(Boolean).join('   ·   '),
  ].filter(Boolean) as string[];
  pdf.font(F.reg).fontSize(8.2).fill(MUTED);
  let cy = companyTop + 22;
  for (const line of companyLines) {
    pdf.text(line, textX, cy, { width: 320, ellipsis: true, lineBreak: false });
    cy += 11.5;
  }

  // Title badge + document number (right)
  const badgeHeight = template === 'minimal' ? 30 : 28;
  pdf.roundedRect(badgeX, badgeY, badgeW, badgeHeight, 4)
    .lineWidth(template === 'minimal' ? 1 : 0)
    .fillAndStroke(template === 'minimal' ? WHITE : accent, template === 'minimal' ? accent : accent);
  pdf.font(F.bold).fontSize(11).fill(template === 'minimal' ? accent : WHITE)
    .text(doc.title, badgeX, badgeY + 9, { width: badgeW, align: 'center', lineBreak: false });
  pdf.font(F.bold).fontSize(11.5).fill(INK).text(doc.number, badgeX, badgeY + 36, { width: badgeW, align: 'right', lineBreak: false });
  pdf.font(F.reg).fontSize(8.2).fill(MUTED)
    .text(`${T.date} ${fmtDate(doc.date, useHindi ? 'hi-IN' : 'en-IN')}`, badgeX, badgeY + 51, { width: badgeW, align: 'right', lineBreak: false });

  y = Math.max(headerTop(companyTop, headerExtra, logoPosition), cy + 4);
  pdf.lineWidth(template === 'modern' ? 2.4 : 1.4).moveTo(M, y).lineTo(M + CONTENT_W, y).stroke(accentSoft);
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

  const metaRows: [string, string][] = [[T.date, fmtDate(doc.date, useHindi ? 'hi-IN' : 'en-IN')]];
  for (const m of doc.meta ?? []) metaRows.push([m.label, m.value]);
  if (doc.subject) metaRows.push([T.subject, doc.subject]);
  if (doc.projectName) metaRows.push([T.project, doc.projectName]);
  if (doc.placeOfSupply) metaRows.push([T.placeOfSupply, doc.placeOfSupply]);
  if (doc.reference) metaRows.push([T.reference, doc.reference]);

  const detailsH = 24 + metaRows.length * 14 + 8;
  const boxH = Math.max(82, 24 + nameH + 4 + partyLinesH + 10, detailsH);

  pdf.roundedRect(M, y, partyW, boxH, 5).lineWidth(0.8).stroke(BORDER);
  pdf.font(F.label).fontSize(7).fill(accent)
    .text((doc.partyLabel === 'Bill To' ? T.billTo : T.quotationFor), M + 12, y + 10, { lineBreak: false });
  pdf.font(F.bold).fontSize(10.5).fill(INK).text(doc.party.name, M + 12, y + 22, { width: partyW - 24 });
  pdf.font(F.reg).fontSize(8.2).fill(MUTED);
  let py = y + 24 + nameH + 3;
  for (const line of partyLines) {
    pdf.text(line, M + 12, py, { width: partyW - 24, lineBreak: false, ellipsis: true });
    py += pdf.heightOfString(line, { width: partyW - 24 }) + 3;
  }

  const dx = M + partyW + 12;
  pdf.roundedRect(dx, y, detailsW, boxH, 5).fillAndStroke(PANEL, BORDER);
  pdf.font(F.label).fontSize(7).fill(accent).text(T.documentDetails, dx + 10, y + 10, { lineBreak: false });
  let my = y + 24;
  for (const [label, value] of metaRows) {
    pdf.font(F.reg).fontSize(7.6).fill(MUTED).text(label, dx + 10, my, { width: detailsW - 20, lineBreak: false });
    pdf.font(F.bold).fontSize(7.9).fill(INK).text(value, dx + 10, my, { width: detailsW - 20, align: 'right', lineBreak: false, ellipsis: true });
    my += 14;
  }

  y += boxH + 14;

  // ── Items table ──
  const drawTableHead = () => {
    pdf.rect(M, y, CONTENT_W, 24).fill(tableHeadBg);
    pdf.font(F.bold).fontSize(7.2).fill(tableHeadFg);
    let x = M + 8;
    pdf.text('#', x, y + 8.5, { lineBreak: false });
    pdf.text(T.itemDescription, (x += cols.num), y + 8.5, { width: cols.item - 6, lineBreak: false });
    pdf.text(T.hsn, (x += cols.item), y + 8.5, { width: cols.hsn, lineBreak: false });
    pdf.text(T.qty, (x += cols.hsn), y + 8.5, { width: cols.qty - 4, align: 'right', lineBreak: false });
    if (!hidePricing) {
      pdf.text(T.rate, (x += cols.qty), y + 8.5, { width: cols.rate - 4, align: 'right', lineBreak: false });
      pdf.text(T.disc, (x += cols.rate), y + 8.5, { width: cols.disc - 4, align: 'right', lineBreak: false });
      if (showTaxCols) {
        pdf.text(intra ? 'CGST+SGST' : 'IGST', (x += cols.disc), y + 8.5, { width: cols.tax - 4, align: 'right', lineBreak: false });
        pdf.text(T.amount, (x += cols.tax), y + 8.5, { width: cols.amt - 4, align: 'right', lineBreak: false });
      } else {
        pdf.text(T.amount, (x += cols.disc), y + 8.5, { width: cols.amt - 4, align: 'right', lineBreak: false });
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

  const showDescriptions = company.showDescriptions !== false;
  doc.items.forEach((it, idx) => {
    const itemW = cols.item - 8;
    const optional = Boolean(it.isOptional);
    const itemName = optional ? `${it.name}  ·  ${T.optional}` : it.name;
    pdf.font(F.bold).fontSize(8.3);
    const nameH2 = pdf.heightOfString(itemName, { width: itemW });
    let descH = 0;
    if (it.description && showDescriptions) {
      pdf.font(F.reg).fontSize(7.3);
      descH = pdf.heightOfString(it.description, { width: itemW });
    }
    const rowH = Math.max(27, 8 + nameH2 + (it.description && showDescriptions ? descH + 2 : 0) + 8);

    newPageIfNeeded(rowH);

    if (idx % 2 === 1) pdf.rect(M, y, CONTENT_W, rowH).fill(zebra);

    let x = M + 8;
    const rowY = y + 8;
    pdf.font(F.reg).fontSize(8).fill(MUTED);
    pdf.text(String(idx + 1), x, rowY, { lineBreak: false });

    pdf.font(F.bold).fontSize(8.3).fill(optional ? MUTED : INK);
    pdf.text(itemName, (x += cols.num), rowY, { width: itemW, lineBreak: false });
    if (it.description && showDescriptions) {
      pdf.font(F.reg).fontSize(7.3).fill(MUTED);
      pdf.text(it.description, x, rowY + nameH2 + 2, { width: itemW, lineBreak: false });
    }

    pdf.font(F.reg).fontSize(8).fill(INK);
    pdf.text(it.hsnSac ?? '—', (x += cols.item), rowY, { width: cols.hsn, lineBreak: false });
    pdf.text(`${Number(it.quantity)} ${it.unit ?? ''}`.trim(), (x += cols.hsn), rowY, { width: cols.qty - 4, align: 'right', lineBreak: false });
    if (!hidePricing) {
      pdf.text(money(it.rate), (x += cols.qty), rowY, { width: cols.rate - 4, align: 'right', lineBreak: false });
      const disc = Number(it.discountAmt) + Number(it.overallDiscountAmt ?? 0);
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
    const chargeRows = (doc.charges ?? []).filter((c) => Number(c.amount) !== 0);
    const rows: [string, string][] = [
      [T.subtotal, money(doc.subtotal)],
      ...(Number(doc.discountTotal) > 0 ? [[T.discount, `− ${money(doc.discountTotal)}`] as [string, string]] : []),
      ...(Number(doc.overallDiscountTotal ?? 0) > 0
        ? [[doc.overallDiscountLabel || T.overallDiscount, `− ${money(doc.overallDiscountTotal ?? 0)}`] as [string, string]]
        : []),
      [T.taxable, money(doc.taxableTotal)],
      ...(showTaxCols && intra ? [[T.cgst, money(doc.cgstTotal)] as [string, string], [T.sgst, money(doc.sgstTotal)] as [string, string]] : []),
      ...(showTaxCols && !intra ? [[T.igst, money(doc.igstTotal)] as [string, string]] : []),
      ...(chargeRows.length
        ? chargeRows.map((c) => [c.name, money(c.amount)] as [string, string])
        : Number(doc.freight) > 0
          ? [[T.freight, money(doc.freight)] as [string, string]]
          : []),
      ...(Number(doc.roundOff) !== 0 ? [[T.roundOff, money(doc.roundOff)] as [string, string]] : []),
    ];

    const panelW = 268;
    const panelX = M + CONTENT_W - panelW;
    const panelH = 12 + rows.length * 15 + 10 + 30 + 8;

    pdf.font(F.italic).fontSize(8).fill(INK);
    const words = rupeesInWords(Number(doc.grandTotal), doc.language === 'HI' ? 'HI' : 'EN');
    const wordsH = pdf.heightOfString(words, { width: CONTENT_W - panelW - 24 });

    // Totals may start a fresh page: no table header there, it has no rows.
    newPageIfNeeded(Math.max(panelH, wordsH + 34) + 16, false);

    // Amount in words (left of the totals panel)
    pdf.font(F.label).fontSize(7).fill(accent).text(T.amountInWords, M, y + 2, { lineBreak: false });
    pdf.font(F.italic).fontSize(8).fill(INK).text(words, M, y + 14, { width: CONTENT_W - panelW - 24 });

    // Totals panel
    pdf.roundedRect(panelX, y, panelW, panelH, 6).fillAndStroke(PANEL, BORDER);
    let ty = y + 12;
    for (const [label, value] of rows) {
      pdf.font(F.reg).fontSize(8.2).fill(MUTED).text(label, panelX + 14, ty, { width: panelW - 130, lineBreak: false, ellipsis: true });
      pdf.font(F.bold).fontSize(8.2).fill(INK).text(value, panelX + panelW - 124, ty, { width: 110, align: 'right', lineBreak: false });
      ty += 15;
    }
    pdf.lineWidth(0.7).moveTo(panelX + 14, ty - 1).lineTo(panelX + panelW - 14, ty - 1).stroke(BORDER);
    ty += 6;
    pdf.roundedRect(panelX, ty, panelW, 30, 4).fill(accent);
    pdf.font(F.label).fontSize(8.4).fill(WHITE).text(T.grandTotal, panelX + 14, ty + 10, { width: panelW - 130, lineBreak: false });
    pdf.font(F.bold).fontSize(11).fill(WHITE).text(money(doc.grandTotal), panelX + panelW - 124, ty + 9, { width: 110, align: 'right', lineBreak: false });

    y += Math.max(panelH, wordsH + 34) + 18;
  }

  // ── Bank / notes / terms ──
  const bankLines = company.showBank === false ? [] : [
    company.bankName ? `Bank: ${company.bankName}` : null,
    company.bankBranch ? `Branch: ${company.bankBranch}` : null,
    company.accountHolder ? `A/c Holder: ${company.accountHolder}` : null,
    company.accountNumber ? `A/c No: ${company.accountNumber}` : null,
    company.ifsc ? `IFSC: ${company.ifsc}` : null,
    company.upiId ? `UPI: ${company.upiId}` : null,
  ].filter(Boolean) as string[];

  const terms = doc.terms || company.termsConditions;
  const extraSections: [string, string | null][] = [
    [T.payment, doc.paymentTerms ?? null],
    [T.delivery, doc.deliveryTimeline ?? null],
    [T.warranty, doc.warranty ?? null],
    [T.instructions, doc.additionalInstructions ?? null],
  ].filter(([, value]) => Boolean(value)) as [string, string | null][];

  const leftW = 300;
  const rightX = M + leftW + 20;
  const rightW = CONTENT_W - leftW - 20;

  pdf.font(F.reg).fontSize(7.4);
  const notesH = doc.notes ? pdf.heightOfString(doc.notes, { width: leftW }) : 0;
  const thankYou = (company.thankYouMessage ?? '').trim();
  const thankYouH = thankYou ? 14 + pdf.heightOfString(thankYou, { width: leftW }) + 8 : 0;
  const termsH = terms ? pdf.heightOfString(terms, { width: rightW }) : 0;
  const extraH = extraSections.reduce((h, [, value]) => h + 14 + pdf.heightOfString(value ?? '', { width: rightW }), 0);
  const leftH = (bankLines.length ? 14 + bankLines.length * 11 : 0) + (doc.notes ? 16 + notesH : 0) + thankYouH;
  const rightH = (terms ? 14 + termsH : 0) + extraH;
  const showQr = doc.showQr !== false;
  const hasUpi = showQr && Boolean(company.upiId) && company.showBank !== false && Number(doc.grandTotal) > 0;
  const hasPublicQr = showQr && Boolean(doc.publicUrl);
  const qrSpace = hasUpi || hasPublicQr ? 80 : 0;

  // Keep the closing block and signature together on one page.
  if (y + Math.max(leftH, rightH) + qrSpace + 96 > PAGE_H - M - 46) {
    pdf.addPage();
    y = M;
    drawContinuationHeader();
  }

  const blockTop = y;
  let leftY = blockTop;

  if (bankLines.length) {
    pdf.font(F.label).fontSize(7.4).fill(accent).text(T.bank, M, leftY, { lineBreak: false });
    leftY += 14;
    pdf.font(F.reg).fontSize(8).fill(INK);
    for (const line of bankLines) {
      pdf.text(line, M, leftY, { lineBreak: false });
      leftY += 11;
    }
    leftY += 4;
  }

  if (doc.notes) {
    pdf.font(F.label).fontSize(7.4).fill(accent).text(T.notes, M, leftY, { lineBreak: false });
    leftY += 13;
    pdf.font(F.reg).fontSize(7.6).fill(MUTED).text(doc.notes, M, leftY, { width: leftW });
    leftY += notesH + 8;
  }

  if (thankYou) {
    pdf.font(F.italic).fontSize(7.8).fill(accent).text(thankYou, M, leftY + 4, { width: leftW });
    leftY += thankYouH;
  }

  let rightY = blockTop;
  if (terms) {
    pdf.font(F.label).fontSize(7.4).fill(accent).text(T.terms, rightX, rightY, { width: rightW, lineBreak: false });
    pdf.font(F.reg).fontSize(7.3).fill(MUTED).text(terms, rightX, rightY + 14, { width: rightW });
    rightY += 14 + termsH + 8;
  }
  for (const [label, value] of extraSections) {
    pdf.font(F.label).fontSize(7.4).fill(accent).text(label, rightX, rightY, { width: rightW, lineBreak: false });
    const h = pdf.heightOfString(value ?? '', { width: rightW });
    pdf.font(F.reg).fontSize(7.3).fill(MUTED).text(value ?? '', rightX, rightY + 14, { width: rightW });
    rightY += 14 + h + 8;
  }

  let blockBottom = Math.max(leftY, rightY);

  // QR codes — UPI payment and/or the public share link. Content-sized so they
  // never overlap the signature block.
  if (hasUpi || hasPublicQr) {
    let qx = M;
    if (hasUpi) {
      try {
        const dataUri = await upiQrDataUri(company.upiId!, company.name || 'Payee', Number(doc.grandTotal));
        const qrBuf = Buffer.from(dataUri.split(',')[1], 'base64');
        pdf.image(qrBuf, qx, leftY, { width: 54 });
        pdf.font(F.reg).fontSize(6.6).fill(MUTED).text(T.scanToPay, qx, leftY + 58, { width: 84 });
        qx += 70;
      } catch {
        /* QR generation failed: skip */
      }
    }
    if (hasPublicQr && doc.publicUrl) {
      try {
        const dataUri = await qrDataUri(doc.publicUrl);
        const qrBuf = Buffer.from(dataUri.split(',')[1], 'base64');
        pdf.image(qrBuf, qx, leftY, { width: 54 });
        pdf.font(F.reg).fontSize(6.6).fill(MUTED).text(T.scanToView, qx, leftY + 58, { width: 84 });
      } catch {
        /* QR generation failed: skip */
      }
    }
    blockBottom = Math.max(blockBottom, leftY + 76);
  }

  // Signature block, right aligned and anchored near the page bottom when space allows.
  const sigW = 172;
  const sigX = M + CONTENT_W - sigW;
  const sigTop = Math.min(Math.max(blockBottom + 16, PAGE_H - M - 62), PAGE_H - M - 64);

  if (company.showSignature !== false) {
    pdf.font(F.bold).fontSize(8.5).fill(INK).text(`${T.forCompany} ${company.name || 'My Company'}`, sigX, sigTop, { width: sigW, align: 'center', lineBreak: false });
    if (company.stampPath && company.showStamp !== false) {
      try {
        const stamp = await readUpload(company.stampPath);
        pdf.image(stamp, sigX + 46, sigTop + 8, { fit: [78, 40] });
      } catch {
        /* skip unreadable stamp */
      }
    }
    if (company.signaturePath) {
      try {
        const signature = await readUpload(company.signaturePath);
        pdf.image(signature, sigX + 16, sigTop + 12, { fit: [sigW - 32, 32] });
      } catch {
        /* skip unreadable signature */
      }
    }
    pdf.lineWidth(0.7).moveTo(sigX, sigTop + 46).lineTo(sigX + sigW, sigTop + 46).stroke(BORDER);
    pdf.font(F.reg).fontSize(7.6).fill(MUTED)
      .text(company.signatoryName || T.signatory, sigX, sigTop + 50, { width: sigW, align: 'center', lineBreak: false });
  }

  // ── Footer ──
  // Zero the bottom margin while writing below the content box, otherwise
  // PDFKit treats the footer as overflow and silently appends a blank page.
  const range = pdf.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    pdf.switchToPage(i);
    const savedBottom = pdf.page.margins.bottom;
    pdf.page.margins.bottom = 0;

    // Optional diagonal watermark (e.g. "DRAFT") drawn faintly on every page.
    if (doc.watermarkText) {
      pdf.save();
      pdf.rotate(-35, { origin: [PAGE_W / 2, PAGE_H / 2] });
      pdf.font(F.bold).fontSize(62).fillColor('#000000').fillOpacity(0.06);
      pdf.text(doc.watermarkText, 0, PAGE_H / 2 - 31, { width: PAGE_W, align: 'center', lineBreak: false });
      pdf.restore();
    }

    pdf.lineWidth(0.6).moveTo(M, PAGE_H - 30).lineTo(M + CONTENT_W, PAGE_H - 30).stroke(HAIRLINE);
    pdf.font(F.reg).fontSize(7).fill(MUTED);
    const footerText = company.pdfFooter?.trim() || `${T.generatedOn} ${fmtDate(new Date(), useHindi ? 'hi-IN' : 'en-IN')}`;
    pdf.text(footerText, M, PAGE_H - 24, { width: CONTENT_W - 100, lineBreak: false, ellipsis: true });
    pdf.text(`${T.page} ${i - range.start + 1} ${T.of} ${range.count}`, M, PAGE_H - 24, { width: CONTENT_W, align: 'right', lineBreak: false });
    pdf.page.margins.bottom = savedBottom;
  }

  pdf.end();
  return done;
}

/** Header vertical extent, accounting for a centred or right-aligned logo. */
function headerTop(companyTop: number, _headerExtra: number, logoPosition: string): number {
  // Right-aligned logos push the title badge below the logo.
  if (logoPosition === 'right') return companyTop + 122;
  return companyTop + 70;
}
