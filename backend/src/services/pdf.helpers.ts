import { randomUUID } from 'crypto';
import { getProfile } from './company.service';

/** "1,23,456.78" Indian grouping. */
export function indianNumber(value: string | number): string {
  const [intPart, decPart] = Number(value).toFixed(2).split('.');
  const last3 = intPart.slice(-3);
  const rest = intPart.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest ? `${grouped},` : ''}${last3}.${decPart}`;
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return `${h ? `${ONES[h]} Hundred${r ? ' ' : ''}` : ''}${r ? twoDigits(r) : ''}`;
}

/** Indian numbering: crore / lakh / thousand. Returns "Rupees One Lakh Two Thousand Only". */
export function amountInWords(value: number): string {
  const n = Math.floor(Math.abs(Number(value).toFixed(2) as unknown as number));
  if (n === 0) return 'Zero';
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1_000);
  const rest = n % 1_000;
  const parts: string[] = [];
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${threeDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${threeDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return parts.join(' ');
}

export function rupeesInWords(value: number): string {
  const paise = Math.round((Number(value) - Math.floor(Number(value))) * 100);
  const rupees = amountInWords(value);
  return paise > 0 ? `Rupees ${rupees} and ${twoDigits(paise)} Paise Only` : `Rupees ${rupees} Only`;
}

export function upiQrDataUri(upiId: string, name: string, amount: number): Promise<string> {
  const params = new URLSearchParams({
    pa: upiId,
    pn: name,
    am: Number(amount).toFixed(2),
    cu: 'INR',
  });
  // qrcode is imported lazily so services without UPI don't pay the cost.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const QRCode = require('qrcode') as { toDataURL: (s: string, opts?: { margin?: number; width?: number }) => Promise<string> };
  return QRCode.toDataURL(`upi://pay?${params.toString()}`, { margin: 1, width: 180 });
}

export interface DocCompany {
  name?: string | null;
  gstin?: string | null;
  pan?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  stateCode?: string | null;
  pincode?: string | null;
  mobile?: string | null;
  email?: string | null;
  website?: string | null;
  bankName?: string | null;
  accountHolder?: string | null;
  accountNumber?: string | null;
  ifsc?: string | null;
  upiId?: string | null;
  logoPath?: string | null;
  signaturePath?: string | null;
  termsConditions?: string | null;
}

export interface PdfDoc {
  title: string; // "QUOTATION"
  number: string;
  date: Date;
  meta?: { label: string; value: string }[]; // e.g. Valid Until / Due Date
  partyLabel: string; // "Quotation For" / "Bill To"
  party: { name: string; gstin?: string | null; address?: string | null; mobile?: string | null; email?: string | null };
  placeOfSupply?: string | null;
  taxType: 'INTRA_STATE' | 'INTER_STATE' | 'NONE';
  items: {
    name: string;
    description?: string | null;
    hsnSac?: string | null;
    unit?: string;
    quantity: number | string;
    rate: number | string;
    discountAmt: number | string;
    gstRate: number | string;
    taxable: number | string;
    cgst: number | string;
    sgst: number | string;
    igst: number | string;
    total: number | string;
  }[];
  subtotal: number | string;
  discountTotal: number | string;
  taxableTotal: number | string;
  cgstTotal: number | string;
  sgstTotal: number | string;
  igstTotal: number | string;
  freight: number | string;
  roundOff: number | string;
  grandTotal: number | string;
  notes?: string | null;
  terms?: string | null;
  reference?: string | null;
  /** Delivery notes & similar: hide rate/discount/tax/amount columns and totals. */
  hidePricing?: boolean;
}

export async function getDocCompany(inline?: DocCompany | null): Promise<DocCompany> {
  if (inline && Object.keys(inline).length > 0) return inline;
  return (await getProfile()) as unknown as DocCompany;
}

export function tokenForPublicLink(): string {
  return randomUUID();
}
