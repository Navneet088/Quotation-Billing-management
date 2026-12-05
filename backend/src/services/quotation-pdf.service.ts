import { currentBusinessId } from '../config/tenant';
import { businessToDocCompany, getDocCompany, type PdfDoc } from './pdf.helpers';
import { getProfile } from './company.service';
import { getById } from './quotation.service';
import { renderDocumentPdf } from './pdf.service';
import { resolveTemplate } from './template.service';

export interface QuotationPdfOptions {
  /** Absolute frontend origin used for the customer-facing QR link. */
  publicBaseUrl?: string;
}

function appBaseUrl(explicit?: string): string {
  const base =
    explicit ||
    process.env.PUBLIC_APP_URL ||
    process.env.FRONTEND_URL ||
    process.env.APP_URL ||
    'http://localhost:5173';
  return base.replace(/\/+$/, '');
}

/** Build the printable document payload for a quotation (shared by PDF + email). */
export async function buildQuotationPdf(
  quotationId: string,
  businessId = currentBusinessId(),
  options: QuotationPdfOptions = {},
): Promise<{ buffer: Buffer; quotation: Awaited<ReturnType<typeof getById>>; publicUrl: string | null }> {
  const quotation = await getById(quotationId, businessId);
  const current = businessToDocCompany((await getProfile(businessId)) as unknown as Record<string, unknown>);
  const company = await getDocCompany({ ...current, ...(quotation.companySnapshot as Record<string, unknown>) } as never);

  // A custom preset overrides the business defaults for this quotation only.
  const preset = await resolveTemplate(quotation.template, businessId);
  const baseTemplate = preset
    ? preset.baseTemplate
    : (quotation.template === 'modern' || quotation.template === 'minimal' ? quotation.template : 'classic');

  const effectiveCompany = preset
    ? {
        ...company,
        brandColor: preset.brandColor,
        logoPosition: preset.logoPosition,
        showGst: preset.showGst,
        showBank: preset.showBank,
        showSignature: preset.showSignature,
        showStamp: preset.showStamp,
        showDescriptions: preset.showDescriptions,
        pdfFooter: preset.footerText ?? company.pdfFooter,
      }
    : company;

  const publicUrl = quotation.publicToken
    ? `${appBaseUrl(options.publicBaseUrl)}/public/quotations/${quotation.publicToken}`
    : null;

  const snapshot = quotation.customerSnapshot as {
    name?: string; gstin?: string; address?: string; mobile?: string; email?: string;
  };

  const doc: PdfDoc = {
    title: 'QUOTATION',
    number: quotation.number,
    date: quotation.date,
    meta: quotation.validUntil
      ? [{ label: 'Valid Until', value: new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(quotation.validUntil) }]
      : [],
    partyLabel: 'Quotation For',
    party: {
      name: snapshot.name ?? quotation.customer.name,
      gstin: snapshot.gstin ?? null,
      address: snapshot.address ?? null,
      mobile: snapshot.mobile ?? null,
      email: snapshot.email ?? null,
    },
    placeOfSupply: quotation.customer.state ?? null,
    taxType: quotation.taxType,
    items: quotation.items.map((i) => ({
      name: i.name, description: i.description, hsnSac: i.hsnSac, unit: i.unit,
      quantity: Number(i.quantity), rate: Number(i.rate), discountAmt: Number(i.discountAmt),
      overallDiscountAmt: Number(i.overallDiscountAmt),
      gstRate: Number(i.gstRate), taxable: Number(i.taxable), cgst: Number(i.cgst),
      sgst: Number(i.sgst), igst: Number(i.igst), total: Number(i.total),
      isOptional: i.isOptional, included: !i.isOptional || i.includeInTotal,
    })),
    subtotal: Number(quotation.subtotal),
    discountTotal: Number(quotation.discountTotal),
    overallDiscountTotal: Number(quotation.overallDiscountTotal),
    overallDiscountLabel: quotation.overallDiscountType === 'PERCENT'
      ? `Overall Discount (${Number(quotation.overallDiscountValue)}%)`
      : 'Overall Discount',
    taxableTotal: Number(quotation.taxableTotal),
    cgstTotal: Number(quotation.cgstTotal),
    sgstTotal: Number(quotation.sgstTotal),
    igstTotal: Number(quotation.igstTotal),
    freight: Number(quotation.freight),
    charges: quotation.charges.map((c) => ({
      name: c.name, amount: Number(c.amount), isTaxable: c.isTaxable, gstRate: Number(c.gstRate),
      cgst: Number(c.cgst), sgst: Number(c.sgst), igst: Number(c.igst),
      taxAmount: Number(c.taxAmount), total: Number(c.total),
    })),
    chargesTotal: Number(quotation.chargesTotal),
    chargesTaxTotal: Number(quotation.chargesTaxTotal),
    roundOff: Number(quotation.roundOff),
    grandTotal: Number(quotation.grandTotal),
    notes: quotation.notes,
    terms: quotation.terms,
    paymentTerms: quotation.paymentTerms,
    deliveryTimeline: quotation.deliveryTimeline,
    warranty: quotation.warranty,
    additionalInstructions: quotation.additionalInstructions,
    subject: quotation.subject,
    projectName: quotation.projectName,
    reference: quotation.referenceNumber,
    language: quotation.pdfLanguage as 'EN' | 'HI',
    template: baseTemplate,
    publicUrl,
    showQr: preset ? preset.showQr : true,
    watermarkText: preset?.showWatermark ? (preset.watermarkText || quotation.status) : null,
  };

  const buffer = await renderDocumentPdf(doc, effectiveCompany);
  return { buffer, quotation, publicUrl };
}
