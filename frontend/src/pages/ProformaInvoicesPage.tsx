import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  FileText, Plus, Search, ChevronLeft, ChevronRight, Download, MoreVertical, Pencil,
  Ban, Copy, FileSpreadsheet, Send, X,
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
import { num, type ProformaInvoice } from '@/types/documents';
import { toast } from '@/store/toasts';

const STATUSES = ['DRAFT', 'SENT', 'CONVERTED', 'CANCELLED'] as const;

export default function ProformaInvoicesPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const status = params.get('status') ?? '';
  const page = Number(params.get('page') ?? '1');
  const [deleting, setDeleting] = useState<ProformaInvoice | null>(null);

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      p.delete('page');
      return p;
    });

  const query = new URLSearchParams({ page: String(page), limit: '10', sort: 'date', order: 'desc', ...(search ? { q: search } : {}), ...(status ? { status } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ['proforma-invoices', query.toString()],
    queryFn: () => api.get<ApiList<ProformaInvoice>>(`/proforma-invoices?${query.toString()}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['proforma-invoices'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch<ProformaInvoice>(`/proforma-invoices/${id}/status`, { status }),
    onSuccess: (pi) => {
      toast.success(`Proforma marked ${pi.status.toLowerCase()}`);
      invalidate();
    },
    onError: (e) => toast.error('Status change failed', (e as ApiError).message),
  });

  const duplicate = useMutation({
    mutationFn: (id: string) => api.post<ProformaInvoice>(`/proforma-invoices/${id}/duplicate`),
    onSuccess: (copy) => {
      toast.success(`Duplicated as ${copy.number}`);
      invalidate();
    },
    onError: (e) => toast.error('Duplicate failed', (e as ApiError).message),
  });

  const convert = useMutation({
    mutationFn: (id: string) => api.post<{ number: string; id: string }>(`/proforma-invoices/${id}/convert`),
    onSuccess: (r) => {
      toast.success(`Converted to invoice ${r.number}`);
      invalidate();
    },
    onError: (e) => toast.error('Conversion failed', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ archived?: boolean }>(`/proforma-invoices/${id}`),
    onSuccess: (r) => {
      toast.success(r.archived ? 'Proforma archived' : 'Proforma deleted');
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
        title="Proforma Invoices"
        description="Advance-billing documents — send before the tax invoice, then convert with one click once confirmed."
        actions={
          <Link to="/proforma-invoices/new">
            <Button><Plus size={15} /> New proforma</Button>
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

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
        {isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={search || status ? 'No proforma invoices match your filters' : 'No proforma invoices yet'}
            description={search || status ? 'Try changing the search term or status filter.' : 'Create a proforma invoice, or convert an accepted quotation in one click.'}
            action={!search && !status && (
              <Link to="/proforma-invoices/new"><Button><Plus size={15} /> New proforma</Button></Link>
            )}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Number</TH>
                <TH>Customer</TH>
                <TH>Valid Until</TH>
                <TH>Status</TH>
                <TH className="text-right">Total</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {data.items.map((pi) => (
                <TR key={pi.id}>
                  <TD>
                    <Link to={`/proforma-invoices/${pi.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{pi.number}</Link>
                    <div className="text-[11px] text-slate-400">{formatDate(pi.date)}</div>
                  </TD>
                  <TD className="text-sm">{pi.customer?.name ?? (pi.customerSnapshot as { name?: string })?.name ?? '—'}</TD>
                  <TD className="text-xs text-slate-500">{pi.validUntil ? formatDate(pi.validUntil) : '—'}</TD>
                  <TD><StatusBadge status={pi.status} /></TD>
                  <TD className="text-right font-medium">{formatMoney(num(pi.grandTotal))}</TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <a href={api.downloadUrl(`/proforma-invoices/${pi.id}/pdf`)} target="_blank" rel="noreferrer"
                        className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Download ${pi.number} PDF`}>
                        <Download size={14} />
                      </a>
                      {['DRAFT', 'SENT'].includes(pi.status) && (
                        <Link to={`/proforma-invoices/${pi.id}/edit`} className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={`Edit ${pi.number}`}>
                          <Pencil size={14} />
                        </Link>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label={`More actions for ${pi.number}`}><MoreVertical size={14} /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onClick={() => duplicate.mutate(pi.id)}>
                            <Copy size={13} /> Duplicate
                          </DropdownMenuItem>
                          {pi.status === 'DRAFT' && (
                            <DropdownMenuItem onClick={() => setStatus.mutate({ id: pi.id, status: 'SENT' })}>
                              <Send size={13} /> Mark as sent
                            </DropdownMenuItem>
                          )}
                          {['DRAFT', 'SENT'].includes(pi.status) && (
                            <DropdownMenuItem onClick={() => convert.mutate(pi.id)}>
                              <FileSpreadsheet size={13} /> Convert to invoice
                            </DropdownMenuItem>
                          )}
                          {pi.status !== 'CONVERTED' && pi.status !== 'CANCELLED' && (
                            <DropdownMenuItem onClick={() => setStatus.mutate({ id: pi.id, status: 'CANCELLED' })}>
                              <Ban size={13} /> Cancel proforma
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          {pi.convertedInvoiceId && (
                            <DropdownMenuItem onClick={() => pi.convertedInvoiceId && navigate(`/invoices/${pi.convertedInvoiceId}`)}>
                              <FileSpreadsheet size={13} /> View converted invoice
                            </DropdownMenuItem>
                          )}
                          {pi.status !== 'CONVERTED' && (
                            <DropdownMenuItem className="text-red-600" onClick={() => setDeleting(pi)}>
                              <X size={13} /> Delete
                            </DropdownMenuItem>
                          )}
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
            <span>{formatNumber(data.total, 0)} proforma invoices · page {data.page} of {data.pages}</span>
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
        message="Drafts are removed permanently. Sent proformas are archived so their history stays intact."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
