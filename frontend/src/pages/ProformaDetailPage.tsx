import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Download, Printer, Copy, Pencil, Send, FileSpreadsheet, Trash2, Loader2, Ban,
} from 'lucide-react';
import { api, ApiError, API_URL } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { PageHeader, StatusBadge } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { formatDate } from '@/lib/utils';
import { num, type CompanySnapshot, type ProformaInvoice } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function ProformaDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);

  const { data: proforma, isLoading, error } = useQuery({
    queryKey: ['proforma-invoice', id],
    queryFn: () => api.get<ProformaInvoice>(`/proforma-invoices/${id}`),
  });

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get<CompanySnapshot>('/company'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['proforma-invoice', id] });
    qc.invalidateQueries({ queryKey: ['proforma-invoices'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const setStatus = useMutation({
    mutationFn: (status: string) => api.patch<ProformaInvoice>(`/proforma-invoices/${id}/status`, { status }),
    onSuccess: (pi) => {
      toast.success(`Proforma marked ${pi.status.toLowerCase()}`);
      invalidate();
    },
    onError: (e) => toast.error('Status change failed', (e as ApiError).message),
  });

  const duplicate = useMutation({
    mutationFn: () => api.post<ProformaInvoice>(`/proforma-invoices/${id}/duplicate`),
    onSuccess: (copy) => {
      toast.success(`Duplicated as ${copy.number}`);
      invalidate();
      navigate(`/proforma-invoices/${copy.id}/edit`);
    },
    onError: (e) => toast.error('Duplicate failed', (e as ApiError).message),
  });

  const convert = useMutation({
    mutationFn: () => api.post<{ number: string; id: string }>(`/proforma-invoices/${id}/convert`),
    onSuccess: (r) => {
      toast.success(`Converted to invoice ${r.number}`);
      qc.invalidateQueries({ queryKey: ['proforma-invoice', id] });
      qc.invalidateQueries({ queryKey: ['proforma-invoices'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/invoices/${r.id}`);
    },
    onError: (e) => toast.error('Conversion failed', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: () => api.del<{ archived?: boolean }>(`/proforma-invoices/${id}`),
    onSuccess: () => {
      toast.success('Proforma deleted');
      qc.invalidateQueries({ queryKey: ['proforma-invoices'] });
      navigate('/proforma-invoices');
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(false);
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Loader2 className="animate-spin" /> Loading proforma…
      </div>
    );
  }
  if (error || !proforma) {
    return (
      <div className="py-24 text-center">
        <p className="text-slate-500">Proforma invoice not found.</p>
        <Link to="/proforma-invoices" className={buttonVariants({ variant: 'outline' }) + ' mt-3'}>Back to proforma invoices</Link>
      </div>
    );
  }

  const editable = ['DRAFT', 'SENT'].includes(proforma.status);

  return (
    <div>
      <PageHeader
        title={`${proforma.number}`}
        description={
          <span className="flex items-center gap-2">
            <StatusBadge status={proforma.status} />
            <span>· {formatDate(proforma.date)}</span>
          </span> as unknown as string
        }
        actions={
          <>
            <Link to="/proforma-invoices"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <a href={api.downloadUrl(`/proforma-invoices/${id}/pdf`)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}>
              <Download size={14} /> PDF
            </a>
            <Button variant="outline" onClick={() => window.print()}><Printer size={14} /> Print</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button>Actions</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Document</DropdownMenuLabel>
                {editable && (
                  <DropdownMenuItem onClick={() => navigate(`/proforma-invoices/${id}/edit`)}>
                    <Pencil size={13} /> Edit
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => duplicate.mutate()}>
                  <Copy size={13} /> {duplicate.isPending ? 'Duplicating…' : 'Duplicate'}
                </DropdownMenuItem>
                {proforma.status !== 'CONVERTED' && (
                  <DropdownMenuItem className="text-red-600" onClick={() => setDeleting(true)}>
                    <Trash2 size={13} /> Delete
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Status</DropdownMenuLabel>
                {proforma.status === 'DRAFT' && (
                  <DropdownMenuItem onClick={() => setStatus.mutate('SENT')}>
                    <Send size={13} /> Mark as sent
                  </DropdownMenuItem>
                )}
                {editable && (
                  <DropdownMenuItem onClick={() => setStatus.mutate('CANCELLED')}>
                    <Ban size={13} /> Mark cancelled
                  </DropdownMenuItem>
                )}
                {editable && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Convert</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => convert.mutate()}>
                      <FileSpreadsheet size={13} /> Convert to tax invoice
                    </DropdownMenuItem>
                  </>
                )}
                {proforma.convertedInvoiceId && (
                  <DropdownMenuItem onClick={() => navigate(`/invoices/${proforma.convertedInvoiceId}`)}>
                    <FileSpreadsheet size={13} /> View converted invoice
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <DocumentPreview doc={{
        title: 'PROFORMA INVOICE',
        number: proforma.number,
        date: proforma.date,
        meta: proforma.validUntil ? [{ label: 'Valid Until', value: formatDate(proforma.validUntil) }] : [],
        partyLabel: 'Bill To',
        party: proforma.customerSnapshot ?? {},
        placeOfSupply: proforma.customerSnapshot?.state ?? null,
        taxType: proforma.taxType,
        items: proforma.items,
        subtotal: num(proforma.subtotal),
        discountTotal: num(proforma.discountTotal),
        taxableTotal: num(proforma.taxableTotal),
        cgstTotal: num(proforma.cgstTotal),
        sgstTotal: num(proforma.sgstTotal),
        igstTotal: num(proforma.igstTotal),
        freight: num(proforma.freight),
        roundOff: num(proforma.roundOff),
        grandTotal: num(proforma.grandTotal),
        notes: proforma.notes,
        terms: proforma.terms,
      }} company={proforma.companySnapshot ?? {}} />

      {proforma.convertedInvoiceId && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">
          This proforma was converted to a tax invoice and is now read-only.
        </div>
      )}

      <ConfirmDialog
        open={deleting}
        title={`Delete ${proforma.number}?`}
        message="Drafts are removed permanently. Sent proformas are archived so their history stays intact."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}
