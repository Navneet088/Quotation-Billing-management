import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { currentBusinessId } from '../config/tenant';
import { HttpError } from '../utils/http';
import { resolveParties, partyTaxType, computeTotals, buildItemRows, withDocumentNumber, type DocumentItemInput } from './document.service';

type QuotationSource = Awaited<ReturnType<typeof loadSource>>;

async function loadSource(quotationId: string, businessId: string) {
  const source = await prisma.quotation.findFirst({
    where: { id: quotationId, businessId, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, charges: { orderBy: { position: 'asc' } }, customer: true },
  });
  return source;
}

function sourceItems(source: NonNullable<QuotationSource>): DocumentItemInput[] {
  return source.items.map((i) => ({
    productId: i.productId,
    name: i.name,
    description: i.description,
    hsnSac: i.hsnSac,
    unit: i.unit,
    quantity: Number(i.quantity),
    rate: Number(i.rate),
    discountPct: Number(i.discountPct),
    discountAmt: Number(i.discountAmt),
    gstRate: Number(i.gstRate),
    isOptional: i.isOptional,
    includeInTotal: i.includeInTotal,
  }));
}

async function prepare(source: NonNullable<QuotationSource>) {
  const items = sourceItems(source);
  const { company } = await resolveParties(source.customerId, null, source.businessId);
  const settings = await prisma.appSettings.findFirst();
  const gstEnabled = settings?.gstEnabled ?? true;
  const taxType = partyTaxType(company.stateCode, source.customer.stateCode, gstEnabled);

  const gst = computeTotals({
    items,
    freight: Number(source.freight),
    charges: source.charges.map((c) => ({
      name: c.name, amount: Number(c.amount), isTaxable: c.isTaxable, gstRate: Number(c.gstRate),
    })),
    overallDiscount: {
      type: source.overallDiscountType as 'NONE' | 'PERCENT' | 'AMOUNT',
      value: Number(source.overallDiscountValue),
    },
    roundOff: Number(source.roundOff) !== 0,
    pricesIncludeTax: source.pricesIncludeTax,
    taxType,
  });
  return { items, gst, taxType };
}

/** Converts an accepted/sent quotation into a tax invoice. */
export async function convertQuotationToInvoice(quotationId: string, businessId = currentBusinessId()) {
  const source = await loadSource(quotationId, businessId);
  if (!source) throw new HttpError(404, 'Quotation not found');
  if (source.status === 'CONVERTED') throw new HttpError(409, 'Quotation is already converted');

  const { items, gst, taxType } = await prepare(source);

  return withDocumentNumber('INVOICE', new Date(), async (number) => {
    const invoice = await prisma.invoice.create({
      data: {
        number,
        customerId: source.customerId,
        quotationId: source.id,
        date: new Date(),
        status: 'UNPAID',
        taxType,
        pricesIncludeTax: source.pricesIncludeTax,
        subtotal: new Prisma.Decimal(gst.subtotal),
        discountTotal: new Prisma.Decimal(
          (Number(gst.discountTotal) + Number(gst.overallDiscountTotal)).toFixed(2),
        ),
        taxableTotal: new Prisma.Decimal(gst.taxableTotal),
        cgstTotal: new Prisma.Decimal(gst.cgstTotal),
        sgstTotal: new Prisma.Decimal(gst.sgstTotal),
        igstTotal: new Prisma.Decimal(gst.igstTotal),
        // Other charges are folded into the invoice's single freight field.
        freight: new Prisma.Decimal(gst.chargesTotal),
        roundOff: new Prisma.Decimal(gst.roundOff),
        grandTotal: new Prisma.Decimal(gst.grandTotal),
        balanceDue: new Prisma.Decimal(gst.grandTotal),
        terms: source.terms,
        notes: source.notes,
        customerSnapshot: source.customerSnapshot as Prisma.InputJsonValue,
        companySnapshot: source.companySnapshot as Prisma.InputJsonValue,
        items: { create: buildItemRows(items, gst) },
      },
      include: { items: { orderBy: { position: 'asc' } } },
    });

    await prisma.quotation.update({ where: { id: source.id }, data: { status: 'CONVERTED', convertedToType: 'INVOICE', convertedToId: invoice.id } });
    await prisma.paymentTransaction.create({
      data: {
        type: 'INVOICE_RAISED',
        customerId: source.customerId,
        refType: 'INVOICE',
        refId: invoice.id,
        refNumber: invoice.number,
        debit: new Prisma.Decimal(gst.grandTotal),
        narration: `Invoice ${invoice.number} (from quotation ${source.number})`,
      },
    });
    return invoice;
  });
}

/** Converts a quotation into a proforma invoice. */
export async function convertQuotationToProforma(quotationId: string, businessId = currentBusinessId()) {
  const source = await loadSource(quotationId, businessId);
  if (!source) throw new HttpError(404, 'Quotation not found');
  if (source.status === 'CONVERTED') throw new HttpError(409, 'Quotation is already converted');

  const { items, gst, taxType } = await prepare(source);

  return withDocumentNumber('PROFORMA', new Date(), async (number) => {
    const proforma = await prisma.proformaInvoice.create({
      data: {
        number,
        customerId: source.customerId,
        quotationId: source.id,
        date: new Date(),
        validUntil: source.validUntil,
        status: 'SENT',
        taxType,
        pricesIncludeTax: source.pricesIncludeTax,
        subtotal: new Prisma.Decimal(gst.subtotal),
        discountTotal: new Prisma.Decimal(
          (Number(gst.discountTotal) + Number(gst.overallDiscountTotal)).toFixed(2),
        ),
        taxableTotal: new Prisma.Decimal(gst.taxableTotal),
        cgstTotal: new Prisma.Decimal(gst.cgstTotal),
        sgstTotal: new Prisma.Decimal(gst.sgstTotal),
        igstTotal: new Prisma.Decimal(gst.igstTotal),
        freight: new Prisma.Decimal(gst.chargesTotal),
        roundOff: new Prisma.Decimal(gst.roundOff),
        grandTotal: new Prisma.Decimal(gst.grandTotal),
        terms: source.terms,
        notes: source.notes,
        customerSnapshot: source.customerSnapshot as Prisma.InputJsonValue,
        companySnapshot: source.companySnapshot as Prisma.InputJsonValue,
        items: { create: buildItemRows(items, gst) },
      },
      include: { items: { orderBy: { position: 'asc' } } },
    });

    await prisma.quotation.update({ where: { id: source.id }, data: { status: 'CONVERTED', convertedToType: 'PROFORMA', convertedToId: proforma.id } });
    return proforma;
  });
}
