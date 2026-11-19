import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { Loader2, FileText } from 'lucide-react';
import { api } from '@/services/api';
import { buttonVariants } from '@/components/ui/button';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { num, type Invoice } from '@/types/documents';
import { formatDate, formatMoney } from '@/lib/utils';

/**
 * Public customer-facing invoice page (no auth — the token in the URL is the
 * credential). Read-only: the customer sees the invoice and its payment state.
 */
export default function PublicInvoicePage() {
  const { token = '' } = useParams();

  const { data: invoice, isLoading, error } = useQuery({
    queryKey: ['public-invoice', token],
    queryFn: () => api.get<Invoice>(`/public/invoices/${token}`),
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 text-slate-400">
        <Loader2 className="animate-spin" size={18} /> Loading invoice…
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50">
        <FileText size={36} className="text-slate-300" />
        <p className="text-slate-500">This invoice link is invalid or has expired.</p>
        <a href="/" className={buttonVariants({ variant: 'outline' })}>Go to app</a>
      </div>
    );
  }

  const paid = num(invoice.amountPaid);
  const due = num(invoice.balanceDue);

  return (
    <div className="min-h-screen bg-slate-100 py-6">
      <div className="mx-auto max-w-4xl px-4">
        <DocumentPreview
          doc={{
            title: 'TAX INVOICE',
            number: invoice.number,
            date: invoice.date,
            meta: invoice.dueDate ? [{ label: 'Due Date', value: formatDate(invoice.dueDate) }] : [],
            partyLabel: 'Bill To',
            party: invoice.customerSnapshot ?? {},
            placeOfSupply: invoice.customerSnapshot?.state ?? null,
            taxType: invoice.taxType,
            items: invoice.items,
            subtotal: num(invoice.subtotal),
            discountTotal: num(invoice.discountTotal),
            taxableTotal: num(invoice.taxableTotal),
            cgstTotal: num(invoice.cgstTotal),
            sgstTotal: num(invoice.sgstTotal),
            igstTotal: num(invoice.igstTotal),
            freight: num(invoice.freight),
            roundOff: num(invoice.roundOff),
            grandTotal: num(invoice.grandTotal),
            notes: invoice.notes,
            terms: invoice.terms,
          }}
          company={invoice.companySnapshot ?? {}}
        />

        <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 text-sm shadow-sm">
          {['CANCELLED'].includes(invoice.status) ? (
            <span className="font-medium text-red-600">This invoice has been cancelled.</span>
          ) : due <= 0 ? (
            <span className="font-medium text-emerald-700">This invoice is fully paid. Thank you!</span>
          ) : paid > 0 ? (
            <span className="text-slate-600">
              Payment received: <strong>{formatMoney(paid)}</strong> · Balance due:{' '}
              <strong className="text-red-600">{formatMoney(due)}</strong>
            </span>
          ) : (
            <span className="text-slate-600">
              Amount due: <strong className="text-red-600">{formatMoney(due)}</strong>
              {invoice.dueDate ? ` · payable by ${formatDate(invoice.dueDate)}` : ''}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
