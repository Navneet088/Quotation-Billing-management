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
import { num, type DebitNote } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function DebitNotesPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const page = Number(params.get('page') ?? '1');
  const [deleting, setDeleting] = useState<DebitNote | null>(null);

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      p.delete('page');
      return p;
    });

  const query = new URLSearchParams({ page: String(page), limit: '10', sort: 'date', order: 'desc', ...(search ? { q: search } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ['debit-notes', query.toString()],
    queryFn: () => api.get<ApiList<DebitNote>>(`/debit-notes?${query.toString()}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['debit-notes'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ archived?: boolean }>(`/debit-notes/${id}`),
    onSuccess: () => {
      toast.success('Debit note archived — the ledger was reversed');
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
        title="Debit Notes"
        description="Value returned to a supplier — damaged goods, short deliveries or price corrections."
        actions={
          <Link to="/debit-notes/new">
            <Button><Plus size={15} /> New debit note</Button>
          </Link>
        }
      />

      <div className="mb-3 flex items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-8"
            placeholder="Search number or supplier…"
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
            title={search ? 'No debit notes match your filters' : 'No debit notes yet'}
            description={search ? 'Try changing the search term.' : 'Issue a debit note when you return goods to a supplier or negotiate a price correction.'}
            action={!search && (
              <Link to="/debit-notes/new"><Button><Plus size={15} /> New debit note</Button></Link>
            )}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Number</TH>
                <TH>Supplier</TH>
                <TH>Date</TH>
                <TH>Reason</TH>
                <TH className="text-right">Total</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {data.items.map((dbn) => (
                <TR key={dbn.id}>
                  <TD>
                    <Link to={`/debit-notes/${dbn.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{dbn.number}</Link>
                    <div className="text-[11px] text-slate-400">{formatDate(dbn.date)}</div>
                  </TD>
                  <TD className="text-sm">{dbn.supplier?.name ?? (dbn.supplierSnapshot as { name?: string })?.name ?? '—'}</TD>
                  <TD className="text-xs text-slate-500">{formatDate(dbn.date)}</TD>
                  <TD className="text-xs text-slate-500">{dbn.reason ?? '—'}</TD>
                  <TD className="text-right font-medium">{formatMoney(num(dbn.grandTotal))}</TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <a href={api.downloadUrl(`/debit-notes/${dbn.id}/pdf`)} target="_blank" rel="noreferrer"
                        className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Download ${dbn.number} PDF`}>
                        <Download size={14} />
                      </a>
                      <Link to={`/debit-notes/${dbn.id}/edit`} className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Edit ${dbn.number}`}>
                        <Pencil size={14} />
                      </Link>
                      <Button size="icon" variant="ghost" aria-label={`Delete ${dbn.number}`} onClick={() => setDeleting(dbn)}>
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
            <span>{formatNumber(data.total, 0)} debit notes · page {data.page} of {data.pages}</span>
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
        message="The debit note will be archived and a compensating entry written to the supplier ledger."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
