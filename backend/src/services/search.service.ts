import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { currentBusinessId } from '../config/tenant';

const SEARCH_LIMIT = 5;

/** Grouped global search across masters and documents. Empty query returns empty groups. */
export async function globalSearch(rawQuery: string, businessId = currentBusinessId()) {
  const q = rawQuery.trim();
  if (!q) {
    return {
      query: q,
      groups: [],
      total: 0,
    };
  }

  const term = q.replace(/[%_\\]/g, (m) => `\\${m}`);
  const contains = (mode: Prisma.QueryMode) => ({ contains: term, mode });

  const [customers, suppliers, products, quotations, invoices, receipts, proformas, purchaseOrders] = await Promise.all([
    prisma.customer.findMany({
      where: {
        businessId,
        deletedAt: null,
        OR: [{ name: contains('insensitive') }, { mobile: contains('insensitive') }, { email: contains('insensitive') }, { gstin: contains('insensitive') }],
      },
      select: { id: true, name: true, mobile: true, email: true, city: true },
      take: SEARCH_LIMIT,
      orderBy: { name: 'asc' },
    }),
    prisma.supplier.findMany({
      where: {
        deletedAt: null,
        OR: [{ name: contains('insensitive') }, { mobile: contains('insensitive') }, { email: contains('insensitive') }, { gstin: contains('insensitive') }],
      },
      select: { id: true, name: true, mobile: true, email: true, address: true },
      take: SEARCH_LIMIT,
      orderBy: { name: 'asc' },
    }),
    prisma.product.findMany({
      where: {
        businessId,
        deletedAt: null,
        OR: [{ name: contains('insensitive') }, { sku: contains('insensitive') }, { description: contains('insensitive') }],
      },
      select: { id: true, name: true, sku: true, sellingPrice: true, unit: true },
      take: SEARCH_LIMIT,
      orderBy: { name: 'asc' },
    }),
    prisma.quotation.findMany({
      where: {
        businessId,
        deletedAt: null,
        OR: [{ number: contains('insensitive') }, { customerSnapshot: { path: ['name'], string_contains: term } }],
      },
      select: { id: true, number: true, date: true, status: true, grandTotal: true, customer: { select: { name: true } } },
      take: SEARCH_LIMIT,
      orderBy: { date: 'desc' },
    }),
    prisma.invoice.findMany({
      where: {
        deletedAt: null,
        OR: [{ number: contains('insensitive') }, { customerSnapshot: { path: ['name'], string_contains: term } }],
      },
      select: { id: true, number: true, date: true, status: true, grandTotal: true, customer: { select: { name: true } } },
      take: SEARCH_LIMIT,
      orderBy: { date: 'desc' },
    }),
    prisma.paymentReceipt.findMany({
      where: {
        deletedAt: null,
        OR: [{ number: contains('insensitive') }, { transactionRef: contains('insensitive') }, { customerSnapshot: { path: ['name'], string_contains: term } }],
      },
      select: { id: true, number: true, date: true, amount: true, cancelledAt: true, customer: { select: { name: true } } },
      take: SEARCH_LIMIT,
      orderBy: { date: 'desc' },
    }),
    prisma.proformaInvoice.findMany({
      where: {
        deletedAt: null,
        OR: [{ number: contains('insensitive') }, { customerSnapshot: { path: ['name'], string_contains: term } }],
      },
      select: { id: true, number: true, date: true, status: true, grandTotal: true, customer: { select: { name: true } } },
      take: SEARCH_LIMIT,
      orderBy: { date: 'desc' },
    }),
    prisma.purchaseOrder.findMany({
      where: {
        deletedAt: null,
        OR: [{ number: contains('insensitive') }, { supplierSnapshot: { path: ['name'], string_contains: term } }],
      },
      select: { id: true, number: true, date: true, status: true, grandTotal: true, supplier: { select: { name: true } } },
      take: SEARCH_LIMIT,
      orderBy: { date: 'desc' },
    }),
  ]);

  const groups = [
    { key: 'customers', label: 'Customers', href: '/customers', results: customers.map((c) => ({ id: c.id, title: c.name, subtitle: [c.mobile, c.email, c.city].filter(Boolean).join(' · '), href: `/customers/${c.id}` })) },
    { key: 'suppliers', label: 'Suppliers', href: '/suppliers', results: suppliers.map((s) => ({ id: s.id, title: s.name, subtitle: [s.mobile, s.email, s.address].filter(Boolean).join(' · '), href: `/suppliers/${s.id}` })) },
    { key: 'products', label: 'Products & Services', href: '/products', results: products.map((p) => ({ id: p.id, title: p.name, subtitle: [p.sku, `${Number(p.sellingPrice)} / ${p.unit}`].filter(Boolean).join(' · '), href: `/products/${p.id}` })) },
    { key: 'quotations', label: 'Quotations', href: '/quotations', results: quotations.map((d) => ({ id: d.id, title: d.number, subtitle: [d.customer?.name, d.date.toISOString().slice(0, 10), d.status].filter(Boolean).join(' · '), meta: Number(d.grandTotal), href: `/quotations/${d.id}` })) },
    { key: 'invoices', label: 'Invoices', href: '/invoices', results: invoices.map((d) => ({ id: d.id, title: d.number, subtitle: [d.customer?.name, d.date.toISOString().slice(0, 10), d.status].filter(Boolean).join(' · '), meta: Number(d.grandTotal), href: `/invoices/${d.id}` })) },
    { key: 'receipts', label: 'Payment Receipts', href: '/receipts', results: receipts.map((d) => ({ id: d.id, title: d.number, subtitle: [d.customer?.name, d.date.toISOString().slice(0, 10), d.cancelledAt ? 'CANCELLED' : 'ACTIVE'].filter(Boolean).join(' · '), meta: Number(d.amount), href: `/receipts/${d.id}` })) },
    { key: 'proformas', label: 'Proforma Invoices', href: '/proforma-invoices', results: proformas.map((d) => ({ id: d.id, title: d.number, subtitle: [d.customer?.name, d.date.toISOString().slice(0, 10), d.status].filter(Boolean).join(' · '), meta: Number(d.grandTotal), href: `/proforma-invoices/${d.id}` })) },
    { key: 'purchaseOrders', label: 'Purchase Orders', href: '/purchase-orders', results: purchaseOrders.map((d) => ({ id: d.id, title: d.number, subtitle: [d.supplier?.name, d.date.toISOString().slice(0, 10), d.status].filter(Boolean).join(' · '), meta: Number(d.grandTotal), href: `/purchase-orders/${d.id}` })) },
  ].filter((g) => g.results.length > 0);

  return {
    query: q,
    groups,
    total: groups.reduce((a, g) => a + g.results.length, 0),
  };
}
