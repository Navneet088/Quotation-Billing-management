import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Printer, Pencil, Trash2, Loader2 } from 'lucide-react';
import { api, ApiError, API_URL } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { formatDate } from '@/lib/utils';
import { num, type CompanySnapshot, type DebitNote } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function DebitNoteDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);

  const { data: dbn, isLoading, error } = useQuery({
    queryKey: ['debit-note', id],
    queryFn: () => api.get<DebitNote>(`/debit-notes/${id}`),
  });

  const remove = useMutation({
    mutationFn: () => api.del<{ archived?: boolean }>(`/debit-notes/${id}`),
    onSuccess: () => {
      toast.success('Debit note archived — ledger reversed');
      qc.invalidateQueries({ queryKey: ['debit-notes'] });
      navigate('/debit-notes');
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(false);
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Loader2 className="animate-spin" /> Loading debit note…
      </div>
    );
  }
  if (error || !dbn) {
    return (
      <div className="py-24 text-center">
        <p className="text-slate-500">Debit note not found.</p>
        <Link to="/debit-notes" className={buttonVariants({ variant: 'outline' }) + ' mt-3'}>Back to debit notes</Link>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={`${dbn.number}`}
        description={
          <span className="flex items-center gap-2 text-sm text-slate-500">
            <span>{formatDate(dbn.date)}</span>
            {dbn.reason && <span>· {dbn.reason}</span>}
          </span> as unknown as string
        }
        actions={
          <>
            <Link to="/debit-notes"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <a href={api.downloadUrl(`/debit-notes/${id}/pdf`)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}>
              <Download size={14} /> PDF
            </a>
            <Button variant="outline" onClick={() => window.print()}><Printer size={14} /> Print</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button>Actions</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Document</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => navigate(`/debit-notes/${id}/edit`)}>
                  <Pencil size={13} /> Edit
                </DropdownMenuItem>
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
          title: 'DEBIT NOTE',
          number: dbn.number,
          date: dbn.date,
          meta: dbn.reason ? [{ label: 'Reason', value: dbn.reason }] : [],
          partyLabel: 'Supplier',
          party: dbn.supplierSnapshot ?? {},
          placeOfSupply: dbn.supplierSnapshot?.state ?? null,
          taxType: dbn.taxType,
          items: dbn.items.map((it) => ({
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
          subtotal: num(dbn.taxableTotal),
          discountTotal: 0,
          taxableTotal: num(dbn.taxableTotal),
          cgstTotal: num(dbn.cgstTotal),
          sgstTotal: num(dbn.sgstTotal),
          igstTotal: num(dbn.igstTotal),
          freight: 0,
          roundOff: num(dbn.roundOff),
          grandTotal: num(dbn.grandTotal),
          notes: null,
          terms: null,
        }}
        company={dbn.companySnapshot ?? {}}
      />

      <ConfirmDialog
        open={deleting}
        title={`Delete ${dbn.number}?`}
        message="The debit note will be archived and a compensating entry written to the supplier ledger."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}
