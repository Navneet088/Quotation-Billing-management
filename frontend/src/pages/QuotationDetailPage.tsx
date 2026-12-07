import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Download, Printer, Copy, Pencil, Send, ThumbsUp, ThumbsDown, Globe,
  FileSpreadsheet, Share2, Trash2, Loader2, History, RotateCcw, Mail,
} from 'lucide-react';
import { api, ApiError, API_URL } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { PageHeader, StatusBadge } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { formatDate, formatMoney, formatDateTime } from '@/lib/utils';
import { num, type CompanySnapshot, type Quotation, type QuotationRevision } from '@/types/documents';
import { toast } from '@/store/toasts';
import { features } from '@/config/features';

export default function QuotationDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [publicUrl, setPublicUrl] = useState('');
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');

  const { data: quotation, isLoading, error } = useQuery({
    queryKey: ['quotation', id],
    queryFn: () => api.get<Quotation>(`/quotations/${id}`),
  });

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get<CompanySnapshot>('/company'),
  });

  const { data: revisions } = useQuery({
    queryKey: ['quotation', id, 'revisions'],
    queryFn: () => api.get<QuotationRevision[]>(`/quotations/${id}/revisions`),
    enabled: Boolean(id),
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

  const restore = useMutation({
    mutationFn: (revisionId: string) => api.post<Quotation>(`/quotations/${id}/revisions/${revisionId}/restore`),
    onSuccess: (q) => {
      toast.success(`Restored a previous version of ${q.number}`);
      invalidate();
    },
    onError: (e) => toast.error('Restore failed', (e as ApiError).message),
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

  const sendEmail = useMutation({
    mutationFn: () => api.post<{ to: string }>(`/quotations/${id}/email`, {
      to: emailTo,
      subject: emailSubject.trim() || null,
      message: emailMessage.trim() || null,
    }),
    onSuccess: (r) => {
      toast.success('Quotation emailed', `PDF sent to ${r.to}`);
      setShareOpen(false);
    },
    onError: (e) => toast.error('Email failed', (e as ApiError).message),
  });

  // Prefill the customer's saved email the first time the share dialog opens.
  useEffect(() => {
    if (!shareOpen || !quotation) return;
    setEmailTo((current) => current || quotation.customerSnapshot?.email || '');
    setEmailSubject((current) => current || `Quotation ${quotation.number}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareOpen, quotation]);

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
                {editable && features.documentConversion && (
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
        subject: quotation.subject,
        projectName: quotation.projectName,
        reference: quotation.referenceNumber,
        items: quotation.items,
        subtotal: num(quotation.subtotal),
        discountTotal: num(quotation.discountTotal),
        overallDiscountTotal: num(quotation.overallDiscountTotal),
        overallDiscountLabel: quotation.overallDiscountType === 'PERCENT'
          ? `Overall Discount (${num(quotation.overallDiscountValue)}%)`
          : 'Overall Discount',
        taxableTotal: num(quotation.taxableTotal),
        cgstTotal: num(quotation.cgstTotal),
        sgstTotal: num(quotation.sgstTotal),
        igstTotal: num(quotation.igstTotal),
        charges: quotation.charges,
        freight: num(quotation.freight),
        roundOff: num(quotation.roundOff),
        grandTotal: num(quotation.grandTotal),
        notes: quotation.notes,
        terms: quotation.terms,
        paymentTerms: quotation.paymentTerms,
        deliveryTimeline: quotation.deliveryTimeline,
        warranty: quotation.warranty,
        additionalInstructions: quotation.additionalInstructions,
        language: quotation.pdfLanguage,
      }} company={{ ...(company ?? {}), ...companySnap }} />

      <section className="card-surface mt-4 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History size={16} className="text-slate-400" />
            <h2 className="text-sm font-semibold">Revision history</h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              {quotation.revisionNumber > 0 ? `Current: v${quotation.revisionNumber}` : 'No revisions yet'}
            </span>
          </div>
        </div>
        {!revisions || revisions.length === 0 ? (
          <p className="text-xs text-slate-400">
            The first snapshot is captured when you mark this quotation as sent. Later edits to a sent quotation are stored as numbered revisions.
          </p>
        ) : (
          <ol className="space-y-2">
            {revisions.map((rev) => (
              <li key={rev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Revision {rev.revisionNumber} · {rev.summary || 'Saved version'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {formatDateTime(rev.changedAt)}
                    {rev.changedBy ? ` · ${rev.changedBy}` : ''}
                  </div>
                </div>
                {editable && (
                  <Button
                    size="sm" variant="outline"
                    disabled={restore.isPending}
                    onClick={() => restore.mutate(rev.id)}
                  >
                    <RotateCcw size={13} /> {restore.isPending ? 'Restoring…' : 'Restore'}
                  </Button>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {quotation.convertedToType && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">
          This quotation was converted to a {quotation.convertedToType.toLowerCase()} and is now read-only.
        </div>
      )}

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent title="Share quotation" description="Send the customer-facing link or email the PDF directly — no login needed.">
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2">
              <Input readOnly value={publicUrl} onFocus={(e) => e.currentTarget.select()} />
              <Button variant="outline" onClick={() => share('copy')}><Copy size={14} /> Copy</Button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Button variant="outline" onClick={() => share('whatsapp')}>WhatsApp</Button>
              <Button variant="outline" onClick={() => share('email')}>Email link</Button>
              <Button variant="outline" onClick={() => share('telegram')}>Telegram</Button>
            </div>
            <a href={publicUrl} target="_blank" rel="noreferrer" className="block text-center text-xs text-blue-600 hover:underline">
              Preview the customer-facing page
            </a>

            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/40">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-300">
                <Mail size={13} /> Email the PDF
              </p>
              <Input
                type="email"
                placeholder="customer@example.com"
                value={emailTo}
                onChange={(e) => setEmailTo(e.target.value)}
              />
              <Input
                placeholder="Subject (optional)"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
              />
              <Textarea
                rows={2}
                placeholder="Message (optional) — leave blank for a ready-made note"
                value={emailMessage}
                onChange={(e) => setEmailMessage(e.target.value)}
              />
              <Button
                className="w-full"
                disabled={!emailTo.trim() || sendEmail.isPending}
                onClick={() => sendEmail.mutate()}
              >
                {sendEmail.isPending ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                {sendEmail.isPending ? 'Sending…' : 'Send PDF by email'}
              </Button>
              <p className="text-[11px] text-slate-400">
                SMTP is configured in Settings → Email delivery.
              </p>
            </div>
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
