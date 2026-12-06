import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, Wallet, Ban, Download, Search } from 'lucide-react';
import { api, ApiError, ApiList } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/common';
import RecordPaymentDialog from '@/components/documents/RecordPaymentDialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Table, THead, TBody, TR, TH, TD, TableSkeleton } from '@/components/ui/table';
import { formatMoney, formatNumber, formatDate } from '@/lib/utils';
import { num, type Customer, type PaymentReceipt } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function ReceiptsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const isNewRoute = /\/receipts\/new\/?$/.test(location.pathname);
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const page = Number(params.get('page') ?? '1');
  const [payOpen, setPayOpen] = useState(isNewRoute);
  const [cancelling, setCancelling] = useState<PaymentReceipt | null>(null);

  useEffect(() => {
    if (isNewRoute) setPayOpen(true);
  }, [isNewRoute]);

  const closePay = () => {
    setPayOpen(false);
    if (isNewRoute) navigate('/receipts', { replace: true });
  };

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      p.delete('page');
      return p;
    });

  const customerFilter = params.get('customerId') ?? '';
  const query = new URLSearchParams({
    page: String(page), limit: '10', sort: 'date', order: 'desc',
    ...(search ? { q: search } : {}),
    ...(customerFilter ? { customerId: customerFilter } : {}),
  });
  const { data, isLoading } = useQuery({
    queryKey: ['receipts', query.toString()],
    queryFn: () => api.get<ApiList<PaymentReceipt>>(`/receipts?${query.toString()}`),
  });

  const { data: customers } = useQuery({
    queryKey: ['customers', 'all'],
    queryFn: () => api.get<{ items: Customer[] }>('/customers?limit=100&sort=name&order=asc'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['receipts'] });
    qc.invalidateQueries({ queryKey: ['invoices'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const cancel = useMutation({
    mutationFn: (id: string) => api.post<PaymentReceipt>(`/receipts/${id}/cancel`),
    onSuccess: () => {
      toast.success('Receipt cancelled — allocations reversed');
      setCancelling(null);
      invalidate();
    },
    onError: (e) => {
      toast.error('Cancel failed', (e as ApiError).message);
      setCancelling(null);
    },
  });

  return (
    <div>
      <PageHeader
        title="Payment Receipts"
        description="Record money received, allocate it against invoices and generate printable RC receipts."
        actions={<Button onClick={() => setPayOpen(true)}><Plus size={15} /> Record payment</Button>}
      />

      <div className="mb-3 flex items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-8"
            placeholder="Search customer…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setParam('q', e.target.value);
            }}
          />
        </div>
        <Select className="w-56" value={customerFilter} onChange={(e) => setParam('customerId', e.target.value)}>
          <option value="">All customers</option>
          {customers?.items.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
      </div>

      <div className="overflow-hidden card-surface">
        {isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No receipts yet"
            description="Record a payment against an invoice — partial payments are supported."
            action={<Button onClick={() => setPayOpen(true)}><Plus size={15} /> Record payment</Button>}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Receipt</TH>
                <TH>Customer</TH>
                <TH>Mode</TH>
                <TH className="text-right">Amount</TH>
                <TH>Status</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {data.items.map((rc) => (
                <TR key={rc.id}>
                  <TD>
                    <span className="font-medium">{rc.number}</span>
                    <div className="text-[11px] text-slate-400">{formatDate(rc.date)}</div>
                  </TD>
                  <TD className="text-sm">{rc.customer?.name ?? (rc.customerSnapshot as { name?: string })?.name ?? '—'}</TD>
                  <TD className="text-xs">
                    {rc.mode.replace(/_/g, ' ').toLowerCase()}
                    {rc.transactionRef && <div className="text-[11px] text-slate-400">{rc.transactionRef}</div>}
                  </TD>
                  <TD className="text-right font-medium">{formatMoney(num(rc.amount))}</TD>
                  <TD>
                    {rc.cancelledAt ? (
                      <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-900 dark:text-red-200">cancelled</span>
                    ) : num(rc.unallocated) > 0 ? (
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                        {formatMoney(num(rc.unallocated))} on account
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">allocated</span>
                    )}
                  </TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {!rc.cancelledAt && (
                        <a href={api.downloadUrl(`/receipts/${rc.id}/pdf`)} target="_blank" rel="noreferrer"
                          className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Download ${rc.number} PDF`}>
                          <Download size={14} />
                        </a>
                      )}
                      {!rc.cancelledAt && (
                        <Button size="sm" variant="ghost" onClick={() => setCancelling(rc)}>
                          <Ban size={13} /> <span className="text-xs">Cancel</span>
                        </Button>
                      )}
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-slate-700">
            <span>{formatNumber(data.total, 0)} receipts · page {data.page} of {data.pages}</span>
            <div className="flex gap-1">
              <Button size="icon" variant="outline" disabled={page <= 1}
                onClick={() => setParams((p) => { p.set('page', String(page - 1)); return p; })}>
                <ChevronLeft size={14} />
              </Button>
              <Button size="icon" variant="outline" disabled={page >= (data.pages ?? 1)}
                onClick={() => setParams((p) => { p.set('page', String(page + 1)); return p; })}>
                <ChevronRight size={14} />
              </Button>
            </div>
          </div>
        )}
      </div>

      <RecordPaymentDialog open={payOpen} onClose={closePay} presetCustomerId={customerFilter || undefined} />

      <ConfirmDialog
        open={!!cancelling}
        title={`Cancel ${cancelling?.number}?`}
        message="All invoice allocations made by this receipt are reversed and the invoice balances recomputed. A reversing ledger entry is kept for the audit trail."
        confirmLabel="Cancel receipt"
        destructive
        loading={cancel.isPending}
        onConfirm={() => cancelling && cancel.mutate(cancelling.id)}
        onCancel={() => setCancelling(null)}
      />
    </div>
  );
}
