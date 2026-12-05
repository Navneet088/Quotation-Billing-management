import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileText, Plus, Copy, Trash2, Search, ChevronLeft, ChevronRight, Download, MoreVertical, Pencil } from 'lucide-react';
import { api, ApiError, ApiList } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/card';
import { PageHeader, StatusBadge } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Table, THead, TBody, TR, TH, TD, TableSkeleton } from '@/components/ui/table';
import { formatMoney, formatNumber, formatDate } from '@/lib/utils';
import { num, type Quotation } from '@/types/documents';
import { toast } from '@/store/toasts';
import { useT } from '@/lib/i18n';

const STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED'] as const;

export default function QuotationsPage() {
  const qc = useQueryClient();
  const { t } = useT();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const status = params.get('status') ?? '';
  const dateFrom = params.get('dateFrom') ?? '';
  const dateTo = params.get('dateTo') ?? '';
  const minAmount = params.get('minAmount') ?? '';
  const maxAmount = params.get('maxAmount') ?? '';
  const page = Number(params.get('page') ?? '1');
  const [deleting, setDeleting] = useState<Quotation | null>(null);

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      p.delete('page');
      return p;
    });

  const query = new URLSearchParams({
    page: String(page), limit: '10', sort: 'date', order: 'desc',
    ...(search ? { q: search } : {}),
    ...(status ? { status } : {}),
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
    ...(minAmount ? { minAmount } : {}),
    ...(maxAmount ? { maxAmount } : {}),
  });
  const { data, isLoading } = useQuery({
    queryKey: ['quotations', query.toString()],
    queryFn: () => api.get<ApiList<Quotation>>(`/quotations?${query.toString()}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['quotations'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const duplicate = useMutation({
    mutationFn: (id: string) => api.post<Quotation>(`/quotations/${id}/duplicate`),
    onSuccess: (copy) => {
      toast.success(`Duplicated as ${copy.number}`);
      invalidate();
    },
    onError: (e) => toast.error('Duplicate failed', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ archived?: boolean; deleted?: boolean }>(`/quotations/${id}`),
    onSuccess: (r) => {
      toast.success(r.archived ? 'Quotation archived (has history)' : 'Quotation deleted');
      setDeleting(null);
      invalidate();
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(null);
    },
  });

  return (
    <div>
      <PageHeader
        title={t('quotations')}
        description="Create quotes, track their status, and share branded PDFs with customers."
        actions={
          <Link to="/quotations/new">
            <Button><Plus size={15} /> {t('newQuotation')}</Button>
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
        <Select className="w-40" value={status} onChange={(e) => setParam('status', e.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
          ))}
        </Select>
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">From date</label>
          <Input type="date" className="h-9 w-40" value={dateFrom} onChange={(e) => setParam('dateFrom', e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">To date</label>
          <Input type="date" className="h-9 w-40" value={dateTo} onChange={(e) => setParam('dateTo', e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">Min amount</label>
          <Input type="number" min="0" className="h-9 w-28" value={minAmount} onChange={(e) => setParam('minAmount', e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">Max amount</label>
          <Input type="number" min="0" className="h-9 w-28" value={maxAmount} onChange={(e) => setParam('maxAmount', e.target.value)} />
        </div>
        {(dateFrom || dateTo || minAmount || maxAmount) && (
          <Button
            variant="ghost"
            onClick={() => setParams((p) => {
              ['dateFrom', 'dateTo', 'minAmount', 'maxAmount', 'page'].forEach((k) => p.delete(k));
              return p;
            })}
          >
            Clear filters
          </Button>
        )}
      </div>

      <div className="overflow-hidden card-surface">
        {isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={search || status ? 'No quotations match your filters' : 'No quotations yet'}
            description={search || status ? 'Try changing the search term or status filter.' : 'Create your first quotation to start tracking deals.'}
            action={!search && !status && (
              <Link to="/quotations/new"><Button><Plus size={15} /> New quotation</Button></Link>
            )}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Number</TH>
                <TH>Customer</TH>
                <TH>Date</TH>
                <TH>Status</TH>
                <TH className="text-right">Amount</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {data.items.map((qt) => (
                <TR key={qt.id}>
                  <TD>
                    <Link to={`/quotations/${qt.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{qt.number}</Link>
                  </TD>
                  <TD className="text-sm">{qt.customer?.name ?? (qt.customerSnapshot as { name?: string })?.name ?? '—'}</TD>
                  <TD className="text-xs text-slate-500">{formatDate(qt.date)}</TD>
                  <TD><StatusBadge status={qt.status} /></TD>
                  <TD className="text-right font-medium">{formatMoney(num(qt.grandTotal))}</TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <a href={api.downloadUrl(`/quotations/${qt.id}/pdf`)} target="_blank" rel="noreferrer"
                        className={buttonVariants({ variant: 'ghost', size: 'icon' })}
                        aria-label={`Download ${qt.number} PDF`}>
                        <Download size={14} />
                      </a>
                      {['DRAFT', 'SENT', 'REJECTED'].includes(qt.status) && (
                        <Link to={`/quotations/${qt.id}/edit`} className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Edit ${qt.number}`}>
                          <Pencil size={14} />
                        </Link>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label={`More actions for ${qt.number}`}><MoreVertical size={14} /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onClick={() => duplicate.mutate(qt.id)}>
                            <Copy size={13} /> Duplicate
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-600" onClick={() => setDeleting(qt)}>
                            <Trash2 size={13} /> Delete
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
            <span>{formatNumber(data.total, 0)} quotations · page {data.page} of {data.pages}</span>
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

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.number}?`}
        message="Drafts are removed permanently. Sent quotations are archived so their history stays intact."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
