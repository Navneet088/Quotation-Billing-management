import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Loader2, Printer, User, Wallet } from 'lucide-react';
import { api } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, Badge } from '@/components/ui/card';
import { PageHeader, StatusBadge } from '@/components/ui/common';
import { Table, THead, TBody, TR, TH, TD } from '@/components/ui/table';
import { formatDate, formatMoney } from '@/lib/utils';
import { num, type PaymentReceipt } from '@/types/documents';

export default function ReceiptDetailPage() {
  const { id = '' } = useParams();
  const { data: receipt, isLoading, error } = useQuery({
    queryKey: ['receipt', id],
    queryFn: () => api.get<PaymentReceipt>(`/receipts/${id}`),
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Loader2 className="animate-spin" /> Loading receipt…
      </div>
    );
  }
  if (error || !receipt) {
    return (
      <div className="py-24 text-center">
        <p className="text-slate-500">Receipt not found.</p>
        <Link to="/receipts" className={buttonVariants({ variant: 'outline' }) + ' mt-3'}>Back to receipts</Link>
      </div>
    );
  }

  const snap = receipt.customerSnapshot ?? {};
  const allocations = receipt.allocations ?? [];
  const allocated = allocations.reduce((sum, allocation) => sum + num(allocation.amount), 0);
  const unallocated = num(receipt.unallocated);
  const cancelled = !!receipt.cancelledAt;

  return (
    <div>
      <PageHeader
        title={receipt.number}
        description={`${formatDate(receipt.date)} · ${receipt.mode.replace(/_/g, ' ').toLowerCase()}${cancelled ? ' · cancelled' : ''}`}
        actions={
          <>
            <Link to="/receipts"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            {!cancelled && (
              <a
                href={api.downloadUrl(`/receipts/${id}/pdf`)}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: 'outline' })}
              >
                <Download size={14} /> PDF
              </a>
            )}
            <Button variant="outline" onClick={() => window.print()}><Printer size={14} /> Print</Button>
          </>
        }
      />

      {cancelled && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          This receipt was cancelled on {formatDate(receipt.cancelledAt!)}. All invoice allocations were reversed.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><User size={14} /> Customer</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
            <p className="font-medium text-slate-800 dark:text-slate-100">{snap.name ?? receipt.customer?.name ?? '—'}</p>
            {snap.gstin && <p className="text-xs text-slate-400">GSTIN: {snap.gstin}</p>}
            {snap.mobile && <p className="text-xs">{snap.mobile}</p>}
            {snap.email && <p className="text-xs">{snap.email}</p>}
            {snap.address && <p className="text-xs text-slate-400">{snap.address}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Wallet size={14} /> Payment details</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Date</span><span>{formatDate(receipt.date)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Mode</span><span className="capitalize">{receipt.mode.replace(/_/g, ' ').toLowerCase()}</span></div>
            {receipt.transactionRef && (
              <div className="flex justify-between gap-3"><span className="text-slate-500">Reference</span><span className="text-right">{receipt.transactionRef}</span></div>
            )}
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Status</span>
              {cancelled
                ? <Badge variant="danger">cancelled</Badge>
                : <Badge variant="success">active</Badge>}
            </div>
            {receipt.remarks && <p className="border-t border-slate-100 pt-2 text-xs text-slate-400 dark:border-slate-700">{receipt.remarks}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Amount summary</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Receipt total</span><span className="font-semibold">{formatMoney(num(receipt.amount))}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Allocated to invoices</span><span className="text-emerald-600">{formatMoney(allocated)}</span></div>
            <div className="flex justify-between border-t border-slate-100 pt-2 dark:border-slate-700">
              <span className="text-slate-500">{unallocated > 0 ? 'Unallocated advance' : 'Balance'}</span>
              <span className={unallocated > 0 ? 'font-semibold text-amber-600' : 'font-semibold text-emerald-600'}>{formatMoney(unallocated)}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 overflow-hidden card-surface">
        <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-700">
          <h2 className="font-display text-sm font-semibold text-slate-800 dark:text-slate-100">Invoice allocations</h2>
          <p className="text-xs text-slate-400">Payments applied to open invoices by this receipt.</p>
        </div>
        {allocations.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-slate-400">
            No invoice allocations — the entire amount is recorded as an advance.
          </p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Invoice</TH>
                <TH>Status</TH>
                <TH className="text-right">Allocated</TH>
              </TR>
            </THead>
            <TBody>
              {allocations.map((allocation) => (
                <TR key={allocation.id}>
                  <TD>
                    {allocation.invoice ? (
                      <Link
                        to={`/invoices/${allocation.invoice.id}`}
                        className="font-medium text-blue-700 hover:underline dark:text-blue-400"
                      >
                        {allocation.invoice.number}
                      </Link>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </TD>
                  <TD>{allocation.invoice ? <StatusBadge status={allocation.invoice.status} /> : '—'}</TD>
                  <TD className="text-right font-medium">{formatMoney(num(allocation.amount))}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </div>
    </div>
  );
}
