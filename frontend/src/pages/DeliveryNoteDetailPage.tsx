import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Printer, Copy, Pencil, Trash2, Loader2 } from 'lucide-react';
import { api, ApiError, API_URL } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { formatDate } from '@/lib/utils';
import { num, type CompanySnapshot, type DeliveryNote } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function DeliveryNoteDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);

  const { data: dn, isLoading, error } = useQuery({
    queryKey: ['delivery-note', id],
    queryFn: () => api.get<DeliveryNote>(`/delivery-notes/${id}`),
  });

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get<CompanySnapshot>('/company'),
  });

  const remove = useMutation({
    mutationFn: () => api.del<{ deleted?: boolean }>(`/delivery-notes/${id}`),
    onSuccess: () => {
      toast.success('Delivery note deleted');
      qc.invalidateQueries({ queryKey: ['delivery-notes'] });
      navigate('/delivery-notes');
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(false);
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Loader2 className="animate-spin" /> Loading delivery note…
      </div>
    );
  }
  if (error || !dn) {
    return (
      <div className="py-24 text-center">
        <p className="text-slate-500">Delivery note not found.</p>
        <Link to="/delivery-notes" className={buttonVariants({ variant: 'outline' }) + ' mt-3'}>Back to delivery notes</Link>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={`${dn.number}`}
        description={
          <span className="flex items-center gap-2 text-sm text-slate-500">
            <span>{formatDate(dn.date)}</span>
            {dn.invoice?.number && <span>· from invoice {dn.invoice.number}</span>}
            {dn.receiverName && <span>· received by {dn.receiverName}</span>}
          </span> as unknown as string
        }
        actions={
          <>
            <Link to="/delivery-notes"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <a href={api.downloadUrl(`/delivery-notes/${id}/pdf`)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}>
              <Download size={14} /> PDF
            </a>
            <Button variant="outline" onClick={() => window.print()}><Printer size={14} /> Print</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button>Actions</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Document</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => navigate(`/delivery-notes/${id}/edit`)}>
                  <Pencil size={13} /> Edit
                </DropdownMenuItem>
                {dn.invoiceId && (
                  <DropdownMenuItem onClick={() => navigate(`/delivery-notes/new?invoice=${dn.invoiceId}`)}>
                    <Copy size={13} /> New delivery note from same invoice
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-red-600" onClick={() => setDeleting(true)}>
                  <Trash2 size={13} /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <DocumentPreview
        doc={{
          title: 'DELIVERY NOTE',
          number: dn.number,
          date: dn.date,
          meta: [
            ...(dn.invoice?.number ? [{ label: 'Invoice Ref', value: dn.invoice.number }] : []),
            ...(dn.vehicleNumber ? [{ label: 'Vehicle No', value: dn.vehicleNumber }] : []),
          ],
          partyLabel: 'Deliver To',
          party: dn.customerSnapshot ?? {},
          taxType: 'NONE',
          hidePricing: true,
          items: dn.items.map((it) => ({
            name: it.name,
            hsnSac: it.hsnSac,
            unit: it.unit,
            quantity: num(it.quantity),
            rate: 0, discountAmt: 0, gstRate: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0,
          })),
          subtotal: 0, discountTotal: 0, taxableTotal: 0, cgstTotal: 0, sgstTotal: 0, igstTotal: 0,
          freight: 0, roundOff: 0, grandTotal: 0,
          notes: dn.remarks,
          terms: null,
          reference: dn.receiverName ? `Received By: ${dn.receiverName}` : null,
        }}
        company={dn.companySnapshot ?? company ?? {}}
      />

      <ConfirmDialog
        open={deleting}
        title={`Delete ${dn.number}?`}
        message="Delivery notes have no financial effect, so they are removed permanently."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}
