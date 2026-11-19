import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FileMinus, Plus, Search, ChevronLeft, ChevronRight, Download, Trash2, Pencil, X,
} from 'lucide-react';
import { api, ApiError, ApiList } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Table, THead, TBody, TR, TH, TD, TableSkeleton } from '@/components/ui/table';
import { formatMoney, formatNumber, formatDate } from '@/lib/utils';
import { num, type CreditNote } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function CreditNotesPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const page = Number(params.get('page') ?? '1');
  const [deleting, setDeleting] = useState<CreditNote | null>(null);

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      p.delete('page');
      return p;
    });

  const query = new URLSearchParams({ page: String(page), limit: '10', sort: 'date', order: 'desc', ...(search ? { q: search } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ['credit-notes', query.toString()],
    queryFn: () => api.get<ApiList<CreditNote>>(`/credit-notes?${query.toString()}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['credit-notes'] });
    qc.invalidateQueries({ queryKey: ['invoices'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ archived?: boolean }>(`/credit-notes/${id}`),
    onSuccess: (r) => {
      toast.success(r.archived ? 'Credit note archived — the ledger was reversed' : 'Credit note deleted');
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
        title="Credit Notes"
        description="Money returned or credited back to a customer — linked notes reduce the invoice's balance due automatically."
        actions={
          <Link to="/credit-notes/new">
            <Button><Plus size={15} /> New credit note</Button>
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
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
        {isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={FileMinus}
            title={search ? 'No credit notes match your filters' : 'No credit notes yet'}
            description={search ? 'Try changing the search term.' : 'Issue a credit note when you refund a customer or reverse part of an invoice.'}
            action={!search && (
              <Link to="/credit-notes/new"><Button><Plus size={15} /> New credit note</Button></Link>
            )}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Number</TH>
                <TH>Customer</TH>
                <TH>Invoice Ref</TH>
                <TH>Date</TH>
                <TH className="text-right">Total</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {data.items.map((cn) => (
                <TR key={cn.id}>
                  <TD>
                    <Link to={`/credit-notes/${cn.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{cn.number}</Link>
                    <div className="text-[11px] text-slate-400">{formatDate(cn.date)}</div>
                  </TD>
                  <TD className="text-sm">{cn.customer?.name ?? (cn.customerSnapshot as { name?: string })?.name ?? '—'}</TD>
                  <TD className="text-xs text-slate-500">
                    {cn.invoice?.number ? (
                      <Link to={`/invoices/${cn.invoiceId}`} className="hover:underline">{cn.invoice.number}</Link>
                    ) : '—'}
                  </TD>
                  <TD className="text-xs text-slate-500">{cn.reason ?? '—'}</TD>
                  <TD className="text-right font-medium">{formatMoney(num(cn.grandTotal))}</TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <a href={api.downloadUrl(`/credit-notes/${cn.id}/pdf`)} target="_blank" rel="noreferrer"
                        className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Download ${cn.number} PDF`}>
                        <Download size={14} />
                      </a>
                      <Link to={`/credit-notes/${cn.id}/edit`} className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Edit ${cn.number}`}>
                        <Pencil size={14} />
                      </Link>
                      <Button size="icon" variant="ghost" aria-label={`Delete ${cn.number}`} onClick={() => setDeleting(cn)}>
                        <X size={14} />
                      </Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-slate-700">
            <span>{formatNumber(data.total, 0)} credit notes · page {data.page} of {data.pages}</span>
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
        message={
          deleting?.invoiceId
            ? 'This credit note is linked to an invoice. It will be archived and its effect on the invoice balance reversed through the ledger.'
            : 'Standalone credit notes are removed permanently.'
        }
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
