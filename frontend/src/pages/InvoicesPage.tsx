import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ReceiptText, Plus, Search, ChevronLeft, ChevronRight, Download, MoreVertical, Pencil,
  Ban, Copy, Wallet, X,
} from 'lucide-react';
import { api, ApiError, ApiList } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/card';
import { PageHeader, StatusBadge } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Table, THead, TBody, TR, TH, TD, TableSkeleton } from '@/components/ui/table';
import RecordPaymentDialog from '@/components/documents/RecordPaymentDialog';
import { formatMoney, formatNumber, formatDate } from '@/lib/utils';
import { num, type Invoice } from '@/types/documents';
import { toast } from '@/store/toasts';

const STATUSES = ['DRAFT', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED'] as const;

export default function InvoicesPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const status = params.get('status') ?? '';
  const page = Number(params.get('page') ?? '1');
  const [deleting, setDeleting] = useState<Invoice | null>(null);
  const [paying, setPaying] = useState<Invoice | null>(null);

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      p.delete('page');
      return p;
    });

  const query = new URLSearchParams({ page: String(page), limit: '10', sort: 'date', order: 'desc', ...(search ? { q: search } : {}), ...(status ? { status } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ['invoices', query.toString()],
    queryFn: () => api.get<ApiList<Invoice>>(`/invoices?${query.toString()}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['invoices'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const duplicate = useMutation({
    mutationFn: (id: string) => api.post<Invoice>(`/invoices/${id}/duplicate`),
    onSuccess: (copy) => {
      toast.success(`Duplicated as ${copy.number}`);
      invalidate();
    },
    onError: (e) => toast.error('Duplicate failed', (e as ApiError).message),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => api.patch<Invoice>(`/invoices/${id}/status`, { status: 'CANCELLED' }),
    onSuccess: () => {
      toast.success('Invoice cancelled');
      invalidate();
    },
    onError: (e) => toast.error('Cancel failed', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ archived?: boolean }>(`/invoices/${id}`),
    onSuccess: (r) => {
      toast.success(r.archived ? 'Invoice archived' : 'Invoice deleted');
      setDeleting(null);
      invalidate();
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(null);
    },
  });

  const collectible = ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE'];

  return (
    <div>
      <PageHeader
        title="Invoices"
        description="Tax invoices with payment tracking — record receipts to allocate payments and watch balances clear."
        actions={
          <Link to="/invoices/new">
            <Button><Plus size={15} /> New invoice</Button>
          </Link>
        }
      />

      <div className="mb-3 flex items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-8"
            placeholder="Search number or customer…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setParam('q', e.target.value);
            }}
          />
        </div>
        <Select className="w-44" value={status} onChange={(e) => setParam('status', e.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
          ))}
        </Select>
      </div>

      {/* Quick-filter chips */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {[
          { value: '', label: 'All' },
          { value: 'UNPAID', label: 'Unpaid' },
          { value: 'PARTIALLY_PAID', label: 'Partially paid' },
          { value: 'OVERDUE', label: 'Overdue' },
          { value: 'PAID', label: 'Paid' },
        ].map(({ value, label }) => {
          const active = status === value;
          return (
            <button
              key={value || 'all'}
              onClick={() => setParam('status', value)}
              className={
                'rounded-full px-3 py-1 text-xs font-medium transition-colors ' +
                (active
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-blue-300')
              }
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
        {isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title={search || status ? 'No invoices match your filters' : 'No invoices yet'}
            description={search || status ? 'Try changing the search term or status filter.' : 'Create a tax invoice, or convert an accepted quotation in one click.'}
            action={!search && !status && (
              <Link to="/invoices/new"><Button><Plus size={15} /> New invoice</Button></Link>
            )}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Number</TH>
                <TH>Customer</TH>
                <TH>Due</TH>
                <TH>Status</TH>
                <TH className="text-right">Total</TH>
                <TH className="text-right">Balance</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {data.items.map((inv) => (
                <TR key={inv.id}>
                  <TD>
                    <Link to={`/invoices/${inv.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{inv.number}</Link>
                    <div className="text-[11px] text-slate-400">{formatDate(inv.date)}</div>
                  </TD>
                  <TD className="text-sm">{inv.customer?.name ?? (inv.customerSnapshot as { name?: string })?.name ?? '—'}</TD>
                  <TD className="text-xs text-slate-500">{inv.dueDate ? formatDate(inv.dueDate) : '—'}</TD>
                  <TD><StatusBadge status={inv.status} /></TD>
                  <TD className="text-right font-medium">{formatMoney(num(inv.grandTotal))}</TD>
                  <TD className={`text-right font-medium ${num(inv.balanceDue) > 0 && inv.status !== 'DRAFT' && inv.status !== 'CANCELLED' ? 'text-red-600' : 'text-slate-400'}`}>
                    {inv.status === 'DRAFT' || inv.status === 'CANCELLED' ? '—' : formatMoney(num(inv.balanceDue))}
                  </TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {collectible.includes(inv.status) && (
                        <Button size="sm" variant="outline" onClick={() => setPaying(inv)}>
                          <Wallet size={13} /> Payment
                        </Button>
                      )}
                      <a href={api.downloadUrl(`/invoices/${inv.id}/pdf`)} target="_blank" rel="noreferrer"
                        className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Download ${inv.number} PDF`}>
                        <Download size={14} />
                      </a>
                      {['DRAFT', 'UNPAID'].includes(inv.status) && num(inv.amountPaid) === 0 && (
                        <Link to={`/invoices/${inv.id}/edit`} className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Edit ${inv.number}`}>
                          <Pencil size={14} />
                        </Link>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label={`More actions for ${inv.number}`}><MoreVertical size={14} /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onClick={() => duplicate.mutate(inv.id)}>
                            <Copy size={13} /> Duplicate
                          </DropdownMenuItem>
                          {inv.status !== 'CANCELLED' && inv.status !== 'DRAFT' && (
                            <DropdownMenuItem onClick={() => cancel.mutate(inv.id)}>
                              <Ban size={13} /> Cancel invoice
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-600" onClick={() => setDeleting(inv)}>
                            <X size={13} /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-slate-700">
            <span>{formatNumber(data.total, 0)} invoices · page {data.page} of {data.pages}</span>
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

      <RecordPaymentDialog open={!!paying} onClose={() => setPaying(null)} fixedInvoice={paying} />

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.number}?`}
        message="Drafts are removed permanently. Invoices with payments cannot be deleted — cancel them instead."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
