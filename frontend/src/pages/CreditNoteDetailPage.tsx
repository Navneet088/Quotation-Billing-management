import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Printer, Pencil, Trash2, Loader2, Link2 } from 'lucide-react';
import { api, ApiError, API_URL } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { formatDate } from '@/lib/utils';
import { num, type CompanySnapshot, type CreditNote } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function CreditNoteDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);

  const { data: cn, isLoading, error } = useQuery({
    queryKey: ['credit-note', id],
    queryFn: () => api.get<CreditNote>(`/credit-notes/${id}`),
  });

  const remove = useMutation({
    mutationFn: () => api.del<{ archived?: boolean }>(`/credit-notes/${id}`),
    onSuccess: (r) => {
      toast.success(r.archived ? 'Credit note archived — ledger reversed' : 'Credit note deleted');
      qc.invalidateQueries({ queryKey: ['credit-notes'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      navigate('/credit-notes');
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(false);
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Loader2 className="animate-spin" /> Loading credit note…
      </div>
    );
  }
  if (error || !cn) {
    return (
      <div className="py-24 text-center">
        <p className="text-slate-500">Credit note not found.</p>
        <Link to="/credit-notes" className={buttonVariants({ variant: 'outline' }) + ' mt-3'}>Back to credit notes</Link>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={`${cn.number}`}
        description={
          <span className="flex items-center gap-2 text-sm text-slate-500">
            <span>{formatDate(cn.date)}</span>
            {cn.invoice?.number && <span>· against invoice {cn.invoice.number}</span>}
            {cn.reason && <span>· {cn.reason}</span>}
          </span> as unknown as string
        }
        actions={
          <>
            <Link to="/credit-notes"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <a href={api.downloadUrl(`/credit-notes/${id}/pdf`)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}>
              <Download size={14} /> PDF
            </a>
            <Button variant="outline" onClick={() => window.print()}><Printer size={14} /> Print</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button>Actions</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Document</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => navigate(`/credit-notes/${id}/edit`)}>
                  <Pencil size={13} /> Edit
                </DropdownMenuItem>
                {cn.invoiceId && (
                  <DropdownMenuItem onClick={() => navigate(`/invoices/${cn.invoiceId}`)}>
                    <Link2 size={13} /> View invoice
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
          title: 'CREDIT NOTE',
          number: cn.number,
          date: cn.date,
          meta: [
            ...(cn.invoice?.number ? [{ label: 'Invoice Ref', value: cn.invoice.number }] : []),
            ...(cn.reason ? [{ label: 'Reason', value: cn.reason }] : []),
          ],
          partyLabel: 'Bill To',
          party: cn.customerSnapshot ?? {},
          placeOfSupply: cn.customerSnapshot?.state ?? null,
          taxType: cn.taxType,
          items: cn.items.map((it) => ({
            name: it.name,
            hsnSac: it.hsnSac,
            unit: it.unit,
            quantity: num(it.quantity),
            rate: num(it.rate),
            discountAmt: 0,
            gstRate: num(it.gstRate),
            taxable: num(it.taxable),
            cgst: num(it.cgst),
            sgst: num(it.sgst),
            igst: num(it.igst),
            total: num(it.total),
          })),
          subtotal: num(cn.taxableTotal),
          discountTotal: 0,
          taxableTotal: num(cn.taxableTotal),
          cgstTotal: num(cn.cgstTotal),
          sgstTotal: num(cn.sgstTotal),
          igstTotal: num(cn.igstTotal),
          freight: 0,
          roundOff: num(cn.roundOff),
          grandTotal: num(cn.grandTotal),
          notes: null,
          terms: null,
        }}
        company={cn.companySnapshot ?? {}}
      />

      <ConfirmDialog
        open={deleting}
        title={`Delete ${cn.number}?`}
        message={
          cn.invoiceId
            ? 'This credit note is linked to an invoice. It will be archived and its effect on the invoice balance reversed through the ledger.'
            : 'Standalone credit notes are removed permanently.'
        }
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}
