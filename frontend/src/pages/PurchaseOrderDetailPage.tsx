import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Download, Printer, Copy, Pencil, CheckCircle2, Trash2, Loader2, Ban,
} from 'lucide-react';
import { api, ApiError, API_URL } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { PageHeader, StatusBadge } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { formatDate } from '@/lib/utils';
import type { CompanySnapshot, PurchaseOrder } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function PurchaseOrderDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);

  const { data: po, isLoading, error } = useQuery({
    queryKey: ['purchase-order', id],
    queryFn: () => api.get<PurchaseOrder>(`/purchase-orders/${id}`),
  });

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get<CompanySnapshot>('/company'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['purchase-order', id] });
    qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const setStatus = useMutation({
    mutationFn: (status: string) => api.patch<PurchaseOrder>(`/purchase-orders/${id}/status`, { status }),
    onSuccess: (updated) => {
      toast.success(`Purchase order marked ${updated.status.toLowerCase()}`);
      invalidate();
    },
    onError: (e) => toast.error('Status change failed', (e as ApiError).message),
  });

  const duplicate = useMutation({
    mutationFn: () => api.post<PurchaseOrder>(`/purchase-orders/${id}/duplicate`),
    onSuccess: (copy) => {
      toast.success(`Duplicated as ${copy.number}`);
      invalidate();
      navigate(`/purchase-orders/${copy.id}/edit`);
    },
    onError: (e) => toast.error('Duplicate failed', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: () => api.del<{ archived?: boolean }>(`/purchase-orders/${id}`),
    onSuccess: () => {
      toast.success('Purchase order deleted');
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      navigate('/purchase-orders');
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(false);
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Loader2 className="animate-spin" /> Loading purchase order…
      </div>
    );
  }
  if (error || !po) {
    return (
      <div className="py-24 text-center">
        <p className="text-slate-500">Purchase order not found.</p>
        <Link to="/purchase-orders" className={buttonVariants({ variant: 'outline' }) + ' mt-3'}>Back to purchase orders</Link>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={`${po.number}`}
        description={
          <span className="flex items-center gap-2">
            <StatusBadge status={po.status} />
            <span>· {formatDate(po.date)}</span>
          </span> as unknown as string
        }
        actions={
          <>
            <Link to="/purchase-orders"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <a href={api.downloadUrl(`/purchase-orders/${id}/pdf`)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}>
              <Download size={14} /> PDF
            </a>
            <Button variant="outline" onClick={() => window.print()}><Printer size={14} /> Print</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button>Actions</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Document</DropdownMenuLabel>
                {po.status === 'OPEN' && (
                  <DropdownMenuItem onClick={() => navigate(`/purchase-orders/${id}/edit`)}>
                    <Pencil size={13} /> Edit
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => duplicate.mutate()}>
                  <Copy size={13} /> {duplicate.isPending ? 'Duplicating…' : 'Duplicate'}
                </DropdownMenuItem>
                <DropdownMenuItem className="text-red-600" onClick={() => setDeleting(true)}>
                  <Trash2 size={13} /> Delete
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Status</DropdownMenuLabel>
                {po.status === 'OPEN' && (
                  <>
                    <DropdownMenuItem onClick={() => setStatus.mutate('CLOSED')}>
                      <CheckCircle2 size={13} /> Mark closed (goods received)
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setStatus.mutate('CANCELLED')}>
                      <Ban size={13} /> Mark cancelled
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <DocumentPreview doc={{
        title: 'PURCHASE ORDER',
        number: po.number,
        date: po.date,
        meta: po.expectedDelivery ? [{ label: 'Expected Delivery', value: formatDate(po.expectedDelivery) }] : [],
        partyLabel: 'Supplier',
        party: po.supplierSnapshot ?? {},
        placeOfSupply: po.supplierSnapshot?.state ?? null,
        taxType: po.taxType,
        items: po.items,
        subtotal: Number(po.subtotal),
        discountTotal: Number(po.discountTotal),
        taxableTotal: Number(po.taxableTotal),
        cgstTotal: Number(po.cgstTotal),
        sgstTotal: Number(po.sgstTotal),
        igstTotal: Number(po.igstTotal),
        freight: Number(po.freight),
        roundOff: Number(po.roundOff),
        grandTotal: Number(po.grandTotal),
        notes: po.notes,
        terms: po.terms,
      }} company={po.companySnapshot ?? company ?? {}} />

      <ConfirmDialog
        open={deleting}
        title={`Delete ${po.number}?`}
        message="Open purchase orders are removed permanently. Closed and cancelled ones are archived so their history stays intact."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}
