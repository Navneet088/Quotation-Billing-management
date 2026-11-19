import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ShoppingCart, Plus, Search, ChevronLeft, ChevronRight, Download, MoreVertical, Pencil,
  Ban, Copy, CheckCircle2, X,
} from 'lucide-react';
import { api, ApiError, ApiList } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/card';
import { PageHeader, StatusBadge } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Table, THead, TBody, TR, TH, TD, TableSkeleton } from '@/components/ui/table';
import { formatMoney, formatNumber, formatDate } from '@/lib/utils';
import { num, type PurchaseOrder } from '@/types/documents';
import { toast } from '@/store/toasts';

const STATUSES = ['OPEN', 'CLOSED', 'CANCELLED'] as const;

export default function PurchaseOrdersPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const status = params.get('status') ?? '';
  const page = Number(params.get('page') ?? '1');
  const [deleting, setDeleting] = useState<PurchaseOrder | null>(null);

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      p.delete('page');
      return p;
    });

  const query = new URLSearchParams({ page: String(page), limit: '10', sort: 'date', order: 'desc', ...(search ? { q: search } : {}), ...(status ? { status } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ['purchase-orders', query.toString()],
    queryFn: () => api.get<ApiList<PurchaseOrder>>(`/purchase-orders?${query.toString()}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch<PurchaseOrder>(`/purchase-orders/${id}/status`, { status }),
    onSuccess: (po) => {
      toast.success(`Purchase order marked ${po.status.toLowerCase()}`);
      invalidate();
    },
    onError: (e) => toast.error('Status change failed', (e as ApiError).message),
  });

  const duplicate = useMutation({
    mutationFn: (id: string) => api.post<PurchaseOrder>(`/purchase-orders/${id}/duplicate`),
    onSuccess: (copy) => {
      toast.success(`Duplicated as ${copy.number}`);
      invalidate();
    },
    onError: (e) => toast.error('Duplicate failed', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ archived?: boolean }>(`/purchase-orders/${id}`),
    onSuccess: (r) => {
      toast.success(r.archived ? 'Purchase order archived' : 'Purchase order deleted');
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
        title="Purchase Orders"
        description="Orders you raise against suppliers — track expected deliveries and close them when goods arrive."
        actions={
          <Link to="/purchase-orders/new">
            <Button><Plus size={15} /> New purchase order</Button>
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
        <Select className="w-44" value={status} onChange={(e) => setParam('status', e.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
          ))}
        </Select>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
        {isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title={search || status ? 'No purchase orders match your filters' : 'No purchase orders yet'}
            description={search || status ? 'Try changing the search term or status filter.' : 'Raise a purchase order against one of your suppliers.'}
            action={!search && !status && (
              <Link to="/purchase-orders/new"><Button><Plus size={15} /> New purchase order</Button></Link>
            )}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Number</TH>
                <TH>Supplier</TH>
                <TH>Expected Delivery</TH>
                <TH>Status</TH>
                <TH className="text-right">Total</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {data.items.map((po) => (
                <TR key={po.id}>
                  <TD>
                    <Link to={`/purchase-orders/${po.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{po.number}</Link>
                    <div className="text-[11px] text-slate-400">{formatDate(po.date)}</div>
                  </TD>
                  <TD className="text-sm">{po.supplier?.name ?? (po.supplierSnapshot as { name?: string })?.name ?? '—'}</TD>
                  <TD className="text-xs text-slate-500">{po.expectedDelivery ? formatDate(po.expectedDelivery) : '—'}</TD>
                  <TD><StatusBadge status={po.status} /></TD>
                  <TD className="text-right font-medium">{formatMoney(num(po.grandTotal))}</TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <a href={api.downloadUrl(`/purchase-orders/${po.id}/pdf`)} target="_blank" rel="noreferrer"
                        className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Download ${po.number} PDF`}>
                        <Download size={14} />
                      </a>
                      {po.status === 'OPEN' && (
                        <Link to={`/purchase-orders/${po.id}/edit`} className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Edit ${po.number}`}>
                          <Pencil size={14} />
                        </Link>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label={`More actions for ${po.number}`}><MoreVertical size={14} /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onClick={() => duplicate.mutate(po.id)}>
                            <Copy size={13} /> Duplicate
                          </DropdownMenuItem>
                          {po.status === 'OPEN' && (
                            <DropdownMenuItem onClick={() => setStatus.mutate({ id: po.id, status: 'CLOSED' })}>
                              <CheckCircle2 size={13} /> Mark closed
                            </DropdownMenuItem>
                          )}
                          {po.status === 'OPEN' && (
                            <DropdownMenuItem onClick={() => setStatus.mutate({ id: po.id, status: 'CANCELLED' })}>
                              <Ban size={13} /> Mark cancelled
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-600" onClick={() => setDeleting(po)}>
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
            <span>{formatNumber(data.total, 0)} purchase orders · page {data.page} of {data.pages}</span>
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
        message="Open purchase orders are removed permanently. Closed and cancelled ones are archived so their history stays intact."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
