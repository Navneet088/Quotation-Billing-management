import { fmtMoney, fmtNum } from '@/lib/format';
import { rupeesInWords } from '@/lib/words';
import { api } from '@/services/api';
import type { CompanySnapshot, CustomerSnapshot, DocumentItem, QuotationCharge, TaxType } from '@/types/documents';

export interface DocumentPreviewData {
  title: string;
  number: string;
  date: string | Date;
  meta?: { label: string; value: string }[];
  partyLabel: string;
  party: CustomerSnapshot;
  placeOfSupply?: string | null;
  taxType: TaxType;
  items: DocumentItem[];
  subtotal: string | number;
  discountTotal: string | number;
  overallDiscountTotal?: string | number;
  overallDiscountLabel?: string | null;
  taxableTotal: string | number;
  cgstTotal: string | number;
  sgstTotal: string | number;
  igstTotal: string | number;
  freight: string | number;
  charges?: QuotationCharge[];
  chargesTotal?: string | number;
  roundOff: string | number;
  grandTotal: string | number;
  notes?: string | null;
  terms?: string | null;
  paymentTerms?: string | null;
  deliveryTimeline?: string | null;
  warranty?: string | null;
  additionalInstructions?: string | null;
  subject?: string | null;
  projectName?: string | null;
  /** Quantity-only documents (delivery notes): hide pricing columns and totals. */
  hidePricing?: boolean;
  reference?: string | null;
  /** Controls the amount-in-words language, independent of the UI language. */
  language?: 'EN' | 'HI';
}

/** A4-proportioned printable preview shared by every document page. */
export default function DocumentPreview({ doc, company }: { doc: DocumentPreviewData; company: CompanySnapshot }) {
  const intra = doc.taxType === 'INTRA_STATE';
  const showTax = doc.taxType !== 'NONE' && !doc.hidePricing;
  const hidePricing = doc.hidePricing === true;
  const showDescriptions = company.showDescriptions !== false;
  const showBank = company.showBank !== false;
  const showSignature = company.showSignature !== false;
  const showGst = company.showGst !== false;

  const chargeRows = (doc.charges ?? []).filter((c) => Number(c.amount) !== 0);
  const totals: [string, string][] = [
    ['Subtotal', fmtMoney(doc.subtotal)],
    ...(Number(doc.discountTotal) > 0 ? ([['Discount', `- ${fmtMoney(doc.discountTotal)}`]] as [string, string][]) : []),
    ...(Number(doc.overallDiscountTotal ?? 0) > 0
      ? ([[doc.overallDiscountLabel || 'Overall Discount', `- ${fmtMoney(doc.overallDiscountTotal ?? 0)}`]] as [string, string][])
      : []),
    ['Taxable Value', fmtMoney(doc.taxableTotal)],
    ...(showTax && intra ? ([['CGST', fmtMoney(doc.cgstTotal)], ['SGST', fmtMoney(doc.sgstTotal)]] as [string, string][]) : []),
    ...(showTax && !intra ? ([['IGST', fmtMoney(doc.igstTotal)]] as [string, string][]) : []),
    ...(chargeRows.length
      ? (chargeRows.map((c) => [c.name, fmtMoney(c.amount)] as [string, string]))
      : Number(doc.freight) > 0
        ? ([['Freight & Other Charges', fmtMoney(doc.freight)]] as [string, string][])
        : []),
    ...(Number(doc.roundOff) !== 0 ? ([['Round Off', fmtMoney(doc.roundOff)]] as [string, string][]) : []),
  ];

  const extraSections: [string, string | null][] = [
    ['Payment Terms', doc.paymentTerms ?? null],
    ['Delivery Timeline', doc.deliveryTimeline ?? null],
    ['Warranty', doc.warranty ?? null],
    ['Additional Instructions', doc.additionalInstructions ?? null],
  ].filter(([, v]) => Boolean(v)) as [string, string | null][];

  return (
    <div className="document-preview mx-auto w-full max-w-[820px] bg-white p-8 text-[13px] leading-snug text-slate-800 shadow-sm print:mx-0 print:max-w-none print:p-0 print:shadow-none">
      {/* Header */}
      <div className="mb-4 flex items-start justify-between gap-4 rounded-md border border-blue-100 bg-blue-50/60 p-4 print:rounded-none">
        <div className="flex min-w-0 gap-3">
          {company.logoPath && (
            <img src={api.uploadUrl(company.logoPath)} alt="Logo" className="h-14 w-14 rounded object-contain" />
          )}
          <div className="min-w-0">
            <div className="truncate text-lg font-bold text-slate-900">{company.name || 'My Company'}</div>
            <div className="mt-0.5 space-y-0.5 text-[11px] text-slate-500">
              {company.address && <div>{company.address}</div>}
              <div>{[company.city, company.state, company.pincode].filter(Boolean).join(', ')}</div>
              <div>{[showGst && company.gstin && `GSTIN: ${company.gstin}`, showGst && company.pan && `PAN: ${company.pan}`].filter(Boolean).join(' · ')}</div>
              <div>{[company.mobile, company.email, company.website].filter(Boolean).join(' · ')}</div>
            </div>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="rounded bg-blue-600 px-4 py-2 text-white">
            <div className="text-xs font-bold tracking-wide">{doc.title}</div>
            <div className="text-sm font-bold">{doc.number}</div>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500">Date: {fmtDate(doc.date)}</div>
          {doc.meta?.map((m) => (
            <div key={m.label} className="text-[11px] text-slate-500">{m.label}: {m.value}</div>
          ))}
        </div>
      </div>

      {doc.subject && (
        <div className="mb-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <span className="font-semibold text-slate-700">Subject: </span>
          <span className="text-slate-600">{doc.subject}</span>
          {doc.projectName && <span className="ml-3 text-slate-500">· Project: {doc.projectName}</span>}
        </div>
      )}

      {/* Party */}
      <div className="mb-4 rounded border border-slate-200 p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wide text-blue-600">{doc.partyLabel}</div>
            <div className="mt-0.5 text-base font-semibold text-slate-900">{doc.party.name || '—'}</div>
            <div className="mt-0.5 space-y-0.5 text-xs text-slate-500">
              {doc.party.address && <div>{doc.party.address}</div>}
              <div>{[doc.party.gstin && `GSTIN: ${doc.party.gstin}`, doc.party.mobile, doc.party.email].filter(Boolean).join(' · ')}</div>
            </div>
          </div>
          <div className="shrink-0 text-right text-xs">
            {doc.placeOfSupply && (
              <div>
                <span className="text-slate-400">Place of Supply: </span>
                <span className="font-medium">{doc.placeOfSupply}</span>
              </div>
            )}
            {doc.reference && (
              <div className="mt-1">
                <span className="text-slate-400">Reference: </span>
                <span className="font-medium">{doc.reference}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Items */}
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-blue-600 text-left text-white">
            <th className="px-2 py-2 font-semibold">#</th>
            <th className="px-2 py-2 font-semibold">Item &amp; Description</th>
            <th className="px-2 py-2 font-semibold">HSN/SAC</th>
            <th className="px-2 py-2 text-right font-semibold">Qty</th>
            {!hidePricing && (<>
              <th className="px-2 py-2 text-right font-semibold">Rate</th>
              <th className="px-2 py-2 text-right font-semibold">Disc</th>
              {showTax && <th className="px-2 py-2 text-right font-semibold">{intra ? 'CGST+SGST' : 'IGST'}</th>}
              <th className="px-2 py-2 text-right font-semibold">Amount</th>
            </>)}
          </tr>
        </thead>
        <tbody>
          {doc.items.map((it, i) => (
            <tr key={it.id ?? i} className={`border-b border-slate-100 ${it.isOptional ? 'bg-slate-50/70 text-slate-400' : ''}`}>
              <td className="px-2 py-2 align-top">{i + 1}</td>
              <td className="px-2 py-2 align-top">
                <div className="font-semibold">
                  {it.name}
                  {it.isOptional && <span className="ml-1.5 rounded bg-slate-100 px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-slate-500">Optional</span>}
                </div>
                {it.description && showDescriptions && <div className="text-[11px] text-slate-400">{it.description}</div>}
              </td>
              <td className="px-2 py-2 align-top">{it.hsnSac || '—'}</td>
              <td className="px-2 py-2 text-right align-top">{fmtNum(it.quantity, 2)} {it.unit}</td>
              {!hidePricing && (<>
                <td className="px-2 py-2 text-right align-top">{fmtMoney(it.rate)}</td>
                <td className="px-2 py-2 text-right align-top">
                  {Number(it.discountAmt) + Number(it.overallDiscountAmt ?? 0) > 0
                    ? fmtMoney(Number(it.discountAmt) + Number(it.overallDiscountAmt ?? 0))
                    : '—'}
                </td>
                {showTax && (
                  <td className="px-2 py-2 text-right align-top">{intra ? `${fmtMoney(it.cgst)} + ${fmtMoney(it.sgst)}` : fmtMoney(it.igst)}</td>
                )}
                <td className="px-2 py-2 text-right align-top font-medium">{fmtMoney(it.total)}</td>
              </>)}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals */}
      {!hidePricing && (
        <div className="mt-3 flex justify-end">
          <table className="text-xs">
            <tbody>
              {totals.map(([label, value]) => (
                <tr key={label}>
                  <td className="py-1 pr-8 text-slate-500">{label}</td>
                  <td className="py-1 text-right font-medium">{value}</td>
                </tr>
              ))}
              <tr className="mt-1 bg-blue-600 text-white">
                <td className="px-2 py-1.5 font-bold">GRAND TOTAL</td>
                <td className="px-2 py-1.5 text-right font-bold">{fmtMoney(doc.grandTotal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {!hidePricing && (
        <p className="mt-3 text-xs italic text-slate-500">
          {doc.language === 'HI' ? 'राशि शब्दों में' : 'Amount in words'}: {rupeesInWords(Number(doc.grandTotal), doc.language)}
        </p>
      )}
      {hidePricing && doc.reference && (
        <p className="mt-3 text-xs italic text-slate-500">{doc.reference}</p>
      )}

      {/* Bank / notes / terms + signature */}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-6 border-t border-slate-200 pt-4">
        <div className="max-w-[60%] space-y-3 text-xs">
          {showBank && (company.bankName || company.accountNumber || company.upiId) && (
            <div>
              <div className="font-semibold text-slate-800">Bank &amp; Payment Details</div>
              <div className="mt-0.5 space-y-0.5 text-slate-500">
                {company.bankName && <div>Bank: {company.bankName}</div>}
                {company.accountHolder && <div>A/c Holder: {company.accountHolder}</div>}
                {company.accountNumber && <div>A/c No: {company.accountNumber}</div>}
                {company.ifsc && <div>IFSC: {company.ifsc}</div>}
                {company.upiId && <div>UPI: {company.upiId}</div>}
              </div>
            </div>
          )}
          {doc.notes && (
            <div>
              <div className="font-semibold text-slate-800">Notes</div>
              <div className="mt-0.5 whitespace-pre-line text-slate-500">{doc.notes}</div>
            </div>
          )}
          {(doc.terms || company.termsConditions) && (
            <div>
              <div className="font-semibold text-slate-800">Terms &amp; Conditions</div>
              <div className="mt-0.5 whitespace-pre-line text-[11px] text-slate-500">{doc.terms || company.termsConditions}</div>
            </div>
          )}
          {extraSections.map(([label, value]) => (
            <div key={label}>
              <div className="font-semibold text-slate-800">{label}</div>
              <div className="mt-0.5 whitespace-pre-line text-[11px] text-slate-500">{value}</div>
            </div>
          ))}
        </div>
        {showSignature && (
          <div className="w-44 text-center">
            <div className="text-xs font-semibold">For {company.name || 'My Company'}</div>
            {company.stampPath && company.showStamp !== false && (
              <img src={api.uploadUrl(company.stampPath)} alt="Stamp" className="mx-auto my-1 h-12 object-contain" />
            )}
            {company.signaturePath && <img src={api.uploadUrl(company.signaturePath)} alt="Signature" className="mx-auto my-1 h-8 object-contain" />}
            <div className="mt-6 border-t border-slate-300 pt-1 text-[11px] text-slate-500">
              {company.signatoryName || 'Authorized Signatory'}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function fmtDate(value: string | Date) {
  const d = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}
