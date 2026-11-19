import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Truck, Plus, Search, ChevronLeft, ChevronRight, Download, Trash2, Pencil, X,
} from 'lucide-react';
import { api, ApiError, ApiList } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Table, THead, TBody, TR, TH, TD, TableSkeleton } from '@/components/ui/table';
import { formatNumber, formatDate } from '@/lib/utils';
import type { DeliveryNote } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function DeliveryNotesPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const page = Number(params.get('page') ?? '1');
  const [deleting, setDeleting] = useState<DeliveryNote | null>(null);

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      p.delete('page');
      return p;
    });

  const query = new URLSearchParams({ page: String(page), limit: '10', sort: 'date', order: 'desc', ...(search ? { q: search } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ['delivery-notes', query.toString()],
    queryFn: () => api.get<ApiList<DeliveryNote>>(`/delivery-notes?${query.toString()}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['delivery-notes'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ deleted?: boolean }>(`/delivery-notes/${id}`),
    onSuccess: () => {
      toast.success('Delivery note deleted');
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
        title="Delivery Notes"
        description="Proof-of-delivery documents with quantities only — no pricing. Clone one from an invoice to save typing."
        actions={
          <Link to="/delivery-notes/new">
            <Button><Plus size={15} /> New delivery note</Button>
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
            icon={Truck}
            title={search ? 'No delivery notes match your filters' : 'No delivery notes yet'}
            description={search ? 'Try changing the search term.' : 'Create a delivery note, or clone one from an invoice.'}
            action={!search && (
              <Link to="/delivery-notes/new"><Button><Plus size={15} /> New delivery note</Button></Link>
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
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {data.items.map((dn) => (
                <TR key={dn.id}>
                  <TD>
                    <Link to={`/delivery-notes/${dn.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{dn.number}</Link>
                    <div className="text-[11px] text-slate-400">{formatDate(dn.date)}</div>
                  </TD>
                  <TD className="text-sm">{dn.customer?.name ?? (dn.customerSnapshot as { name?: string })?.name ?? '—'}</TD>
                  <TD className="text-xs text-slate-500">{dn.invoice?.number ?? '—'}</TD>
                  <TD className="text-xs text-slate-500">{dn.items?.length ?? 0} item{(dn.items?.length ?? 0) === 1 ? '' : 's'}</TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <a href={api.downloadUrl(`/delivery-notes/${dn.id}/pdf`)} target="_blank" rel="noreferrer"
                        className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Download ${dn.number} PDF`}>
                        <Download size={14} />
                      </a>
                      <Link to={`/delivery-notes/${dn.id}/edit`} className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Edit ${dn.number}`}>
                        <Pencil size={14} />
                      </Link>
                      <Button size="icon" variant="ghost" aria-label={`Delete ${dn.number}`} onClick={() => setDeleting(dn)}>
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
            <span>{formatNumber(data.total, 0)} delivery notes · page {data.page} of {data.pages}</span>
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
        message="Delivery notes have no financial effect, so they are removed permanently."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
