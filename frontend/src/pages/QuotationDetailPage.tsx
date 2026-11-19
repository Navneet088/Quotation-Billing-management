import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Download, Printer, Copy, Pencil, Send, ThumbsUp, ThumbsDown, Globe,
  FileSpreadsheet, Share2, Trash2, Loader2,
} from 'lucide-react';
import { api, ApiError, API_URL } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader, StatusBadge } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { formatDate, formatMoney, formatDateTime } from '@/lib/utils';
import { num, type CompanySnapshot, type Quotation } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function QuotationDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [publicUrl, setPublicUrl] = useState('');

  const { data: quotation, isLoading, error } = useQuery({
    queryKey: ['quotation', id],
    queryFn: () => api.get<Quotation>(`/quotations/${id}`),
  });

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get<CompanySnapshot>('/company'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['quotation', id] });
    qc.invalidateQueries({ queryKey: ['quotations'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const setStatus = useMutation({
    mutationFn: (status: string) => api.patch<Quotation>(`/quotations/${id}/status`, { status }),
    onSuccess: (q) => {
      toast.success(`Quotation marked ${q.status.toLowerCase()}`);
      invalidate();
    },
    onError: (e) => toast.error('Status change failed', (e as ApiError).message),
  });

  const duplicate = useMutation({
    mutationFn: () => api.post<Quotation>(`/quotations/${id}/duplicate`),
    onSuccess: (copy) => {
      toast.success(`Duplicated as ${copy.number}`);
      invalidate();
      navigate(`/quotations/${copy.id}/edit`);
    },
    onError: (e) => toast.error('Duplicate failed', (e as ApiError).message),
  });

  const convert = useMutation({
    mutationFn: (to: 'INVOICE' | 'PROFORMA') => api.post<{ number: string; id: string }>(`/quotations/${id}/convert`, { to }),
    onSuccess: (r, to) => {
      toast.success(`Converted to ${to === 'INVOICE' ? 'invoice' : 'proforma'} ${r.number}`);
      invalidate();
      navigate(to === 'INVOICE' ? '/invoices' : '/proforma-invoices');
    },
    onError: (e) => toast.error('Conversion failed', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: () => api.del<{ archived?: boolean }>(`/quotations/${id}`),
    onSuccess: () => {
      toast.success('Quotation deleted');
      qc.invalidateQueries({ queryKey: ['quotations'] });
      navigate('/quotations');
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(false);
    },
  });

  const openPublicLink = async () => {
    try {
      const { url } = await api.get<{ url: string }>(`/quotations/${id}/link`);
      const absolute = `${window.location.origin}${url}`;
      setPublicUrl(absolute);
      setShareOpen(true);
    } catch (e) {
      toast.error('Could not get share link', (e as ApiError).message);
    }
  };

  const share = (kind: 'whatsapp' | 'email' | 'telegram' | 'copy') => {
    const text = `${quotation?.companySnapshot?.name ?? 'We'} shared quotation ${quotation?.number} for ₹${formatMoney(num(quotation?.grandTotal))}. View it here: ${publicUrl}`;
    if (kind === 'copy') {
      navigator.clipboard?.writeText(publicUrl).then(
        () => toast.success('Link copied'),
        () => toast.error('Copy failed'),
      );
      return;
    }
    const encoded = encodeURIComponent(text);
    const urls = {
      whatsapp: `https://wa.me/?text=${encoded}`,
      email: `mailto:?subject=${encodeURIComponent(`Quotation ${quotation?.number}`)}&body=${encoded}`,
      telegram: `https://t.me/share/url?url=${encodeURIComponent(publicUrl)}&text=${encodeURIComponent(`Quotation ${quotation?.number}`)}`,
    };
    window.open(urls[kind], '_blank');
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Loader2 className="animate-spin" /> Loading quotation…
      </div>
    );
  }
  if (error || !quotation) {
    return (
      <div className="py-24 text-center">
        <p className="text-slate-500">Quotation not found.</p>
        <Link to="/quotations" className={buttonVariants({ variant: 'outline' }) + ' mt-3'}>Back to quotations</Link>
      </div>
    );
  }

  const editable = ['DRAFT', 'SENT', 'REJECTED'].includes(quotation.status);
  const companySnap = quotation.companySnapshot ?? {};

  return (
    <div>
      <PageHeader
        title={`${quotation.number}`}
        description={
          <span className="flex items-center gap-2">
            <StatusBadge status={quotation.status} />
            <span>· {formatDate(quotation.date)}</span>
            {quotation.respondedAt && <span>· customer responded {formatDateTime(quotation.respondedAt)}</span>}
          </span> as unknown as string
        }
        actions={
          <>
            <Link to="/quotations"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <a href={api.downloadUrl(`/quotations/${id}/pdf`)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}>
              <Download size={14} /> PDF
            </a>
            <Button variant="outline" onClick={() => window.print()}><Printer size={14} /> Print</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button><Share2 size={14} /> Actions</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Document</DropdownMenuLabel>
                {editable && (
                  <DropdownMenuItem onClick={() => navigate(`/quotations/${id}/edit`)}>
                    <Pencil size={13} /> Edit
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => duplicate.mutate()}>
                  <Copy size={13} /> {duplicate.isPending ? 'Duplicating…' : 'Duplicate'}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={openPublicLink}>
                  <Globe size={13} /> Copy / share public link
                </DropdownMenuItem>
                <DropdownMenuItem className="text-red-600" onClick={() => setDeleting(true)}>
                  <Trash2 size={13} /> Delete
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Status</DropdownMenuLabel>
                {quotation.status === 'DRAFT' && (
                  <DropdownMenuItem onClick={() => setStatus.mutate('SENT')}>
                    <Send size={13} /> Mark as sent
                  </DropdownMenuItem>
                )}
                {editable && (
                  <>
                    <DropdownMenuItem onClick={() => setStatus.mutate('ACCEPTED')}>
                      <ThumbsUp size={13} /> Mark accepted
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setStatus.mutate('REJECTED')}>
                      <ThumbsDown size={13} /> Mark rejected
                    </DropdownMenuItem>
                  </>
                )}
                {editable && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Convert</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => convert.mutate('INVOICE')}>
                      <FileSpreadsheet size={13} /> Convert to invoice
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <DocumentPreview doc={{
        title: 'QUOTATION',
        number: quotation.number,
        date: quotation.date,
        meta: quotation.validUntil ? [{ label: 'Valid Until', value: formatDate(quotation.validUntil) }] : [],
        partyLabel: 'Quotation For',
        party: quotation.customerSnapshot ?? {},
        placeOfSupply: quotation.customerSnapshot?.state ?? null,
        taxType: quotation.taxType,
        items: quotation.items,
        subtotal: num(quotation.subtotal),
        discountTotal: num(quotation.discountTotal),
        taxableTotal: num(quotation.taxableTotal),
        cgstTotal: num(quotation.cgstTotal),
        sgstTotal: num(quotation.sgstTotal),
        igstTotal: num(quotation.igstTotal),
        freight: num(quotation.freight),
        roundOff: num(quotation.roundOff),
        grandTotal: num(quotation.grandTotal),
        notes: quotation.notes,
        terms: quotation.terms,
      }} company={companySnap} />

      {quotation.convertedToType && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">
          This quotation was converted to a {quotation.convertedToType.toLowerCase()} and is now read-only.
        </div>
      )}

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent title="Share quotation" description="Anyone with this link can view the quotation and respond — no login needed.">
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2">
              <Input readOnly value={publicUrl} onFocus={(e) => e.currentTarget.select()} />
              <Button variant="outline" onClick={() => share('copy')}><Copy size={14} /> Copy</Button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Button variant="outline" onClick={() => share('whatsapp')}>WhatsApp</Button>
              <Button variant="outline" onClick={() => share('email')}>Email</Button>
              <Button variant="outline" onClick={() => share('telegram')}>Telegram</Button>
            </div>
            <a href={publicUrl} target="_blank" rel="noreferrer" className="block text-center text-xs text-blue-600 hover:underline">
              Preview the customer-facing page
            </a>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting}
        title={`Delete ${quotation.number}?`}
        message="Drafts are removed permanently. Sent quotations are archived so their history stays intact."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}
