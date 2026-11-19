import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Download, Printer, Copy, Pencil, Wallet, Ban, Trash2, Loader2, Clock, Share2,
} from 'lucide-react';
import { api, ApiError, API_URL } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { PageHeader, StatusBadge } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import RecordPaymentDialog from '@/components/documents/RecordPaymentDialog';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatDate, formatMoney, formatDateTime } from '@/lib/utils';
import { num, type Invoice } from '@/types/documents';
import { toast } from '@/store/toasts';

export default function InvoiceDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [publicUrl, setPublicUrl] = useState('');

  const { data: invoice, isLoading, error } = useQuery({
    queryKey: ['invoice', id],
    queryFn: () => api.get<Invoice>(`/invoices/${id}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['invoice', id] });
    qc.invalidateQueries({ queryKey: ['invoices'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const openPublicLink = async () => {
    try {
      const { url } = await api.get<{ url: string }>(`/invoices/${id}/link`);
      const absolute = `${window.location.origin}${url}`;
      setPublicUrl(absolute);
      setShareOpen(true);
    } catch (e) {
      toast.error('Could not get share link', (e as ApiError).message);
    }
  };

  const share = (kind: 'whatsapp' | 'email' | 'telegram' | 'copy') => {
    const text = `${invoice?.companySnapshot?.name ?? 'We'} shared invoice ${invoice?.number} for ₹${formatMoney(num(invoice?.grandTotal))}. View it here: ${publicUrl}`;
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
      email: `mailto:?subject=${encodeURIComponent(`Invoice ${invoice?.number}`)}&body=${encoded}`,
      telegram: `https://t.me/share/url?url=${encodeURIComponent(publicUrl)}&text=${encodeURIComponent(`Invoice ${invoice?.number}`)}`,
    };
    window.open(urls[kind], '_blank');
  };

  const duplicate = useMutation({
    mutationFn: () => api.post<Invoice>(`/invoices/${id}/duplicate`),
    onSuccess: (copy) => {
      toast.success(`Duplicated as ${copy.number}`);
      invalidate();
      navigate(`/invoices/${copy.id}/edit`);
    },
    onError: (e) => toast.error('Duplicate failed', (e as ApiError).message),
  });

  const cancel = useMutation({
    mutationFn: () => api.patch<Invoice>(`/invoices/${id}/status`, { status: 'CANCELLED' }),
    onSuccess: () => {
      toast.success('Invoice cancelled');
      invalidate();
    },
    onError: (e) => toast.error('Cancel failed', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: () => api.del<{ archived?: boolean }>(`/invoices/${id}`),
    onSuccess: () => {
      toast.success('Invoice deleted');
      qc.invalidateQueries({ queryKey: ['invoices'] });
      navigate('/invoices');
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(false);
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Loader2 className="animate-spin" /> Loading invoice…
      </div>
    );
  }
  if (error || !invoice) {
    return (
      <div className="py-24 text-center">
        <p className="text-slate-500">Invoice not found.</p>
        <Link to="/invoices" className={buttonVariants({ variant: 'outline' }) + ' mt-3'}>Back to invoices</Link>
      </div>
    );
  }

  const snap = invoice.customerSnapshot ?? {};
  const liveAllocations = (invoice.allocations ?? []).filter((a) => !a.receipt?.cancelledAt);
  const paid = num(invoice.amountPaid);
  const due = num(invoice.balanceDue);
  const collectible = ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE'].includes(invoice.status);
  const editable = ['DRAFT', 'UNPAID'].includes(invoice.status) && paid === 0;

  return (
    <div>
      <PageHeader
        title={invoice.number}
        description={
          <span className="flex items-center gap-2">
            <StatusBadge status={invoice.status} />
            <span>· {formatDate(invoice.date)}</span>
            {invoice.dueDate && <span>· due {formatDate(invoice.dueDate)}</span>}
            {invoice.quotationId && <Link to={`/quotations/${invoice.quotationId}`} className="text-blue-600 hover:underline">· from quotation</Link>}
          </span> as unknown as string
        }
        actions={
          <>
            {collectible && (
              <Button onClick={() => setPayOpen(true)}><Wallet size={14} /> Record payment</Button>
            )}
            <Button variant="outline" onClick={() => void openPublicLink()}><Share2 size={14} /> Share</Button>
            <a href={api.downloadUrl(`/invoices/${id}/pdf`)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}>
              <Download size={14} /> PDF
            </a>
            <Button variant="outline" onClick={() => window.print()}><Printer size={14} /> Print</Button>
            <Button variant="outline" onClick={() => duplicate.mutate()}><Copy size={14} /> {duplicate.isPending ? '…' : 'Duplicate'}</Button>
            <DropdownMenuish
              invoice={invoice}
              editable={editable}
              onEdit={() => navigate(`/invoices/${id}/edit`)}
              onCancel={() => cancel.mutate()}
              onDelete={() => setDeleting(true)}
              busy={cancel.isPending}
            />
          </>
        }
      />

      {/* Payment summary */}
      {!['DRAFT', 'CANCELLED'].includes(invoice.status) && (
        <div className="mb-4 grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-white p-4 text-center shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div>
            <div className="text-xs text-slate-500">Grand Total</div>
            <div className="text-lg font-semibold">{formatMoney(num(invoice.grandTotal))}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Received</div>
            <div className="text-lg font-semibold text-emerald-600 dark:text-emerald-400">{formatMoney(paid)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Balance Due</div>
            <div className={`text-lg font-semibold ${due > 0 ? 'text-red-600 dark:text-red-400' : ''}`}>{formatMoney(due)}</div>
          </div>
        </div>
      )}

      <DocumentPreview doc={{
        title: 'TAX INVOICE',
        number: invoice.number,
        date: invoice.date,
        meta: [
          ...(invoice.dueDate ? [{ label: 'Due Date', value: formatDate(invoice.dueDate) }] : []),
          ...(invoice.paymentTerms ? [{ label: 'Terms', value: invoice.paymentTerms }] : []),
        ],
        partyLabel: 'Bill To',
        party: snap,
        placeOfSupply: invoice.customerSnapshot?.state ?? null,
        taxType: invoice.taxType,
        items: invoice.items,
        subtotal: num(invoice.subtotal),
        discountTotal: num(invoice.discountTotal),
        taxableTotal: num(invoice.taxableTotal),
        cgstTotal: num(invoice.cgstTotal),
        sgstTotal: num(invoice.sgstTotal),
        igstTotal: num(invoice.igstTotal),
        freight: num(invoice.freight),
        roundOff: num(invoice.roundOff),
        grandTotal: num(invoice.grandTotal),
        notes: invoice.notes,
        terms: invoice.terms,
      }} company={invoice.companySnapshot ?? {}} />

      {(invoice.transportDetails || invoice.vehicleNumber) && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <strong className="font-medium">Transport:</strong> {[invoice.transportDetails, invoice.vehicleNumber].filter(Boolean).join(' · ')}
        </div>
      )}

      {/* Payment history */}
      {liveAllocations.length > 0 && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="mb-2 text-sm font-semibold">Payments received</div>
          <ul className="space-y-1 text-sm">
            {liveAllocations.map((a) => (
              <li key={a.id} className="flex items-center justify-between rounded px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-700/50">
                <span className="flex items-center gap-2 text-slate-500">
                  <Clock size={13} /> {formatDate(a.receipt?.date)} · {a.receipt?.number} ({a.receipt?.mode.replace(/_/g, ' ').toLowerCase()})
                </span>
                <span className="font-medium text-emerald-600 dark:text-emerald-400">+ {formatMoney(num(a.amount))}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {invoice.status === 'CANCELLED' && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200">
          This invoice was cancelled{invoice.cancelledAt ? ` on ${formatDateTime(invoice.cancelledAt)}` : ''} and is read-only.
        </div>
      )}

      <RecordPaymentDialog open={payOpen} onClose={() => setPayOpen(false)} fixedInvoice={invoice} />

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent title="Share invoice" description="Anyone with this link can view the invoice and its payment status — no login needed.">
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
        title={`Delete ${invoice.number}?`}
        message="Drafts are removed permanently. Invoices with payments cannot be deleted — cancel them instead."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}

function DropdownMenuish({ invoice, editable, onEdit, onCancel, onDelete, busy }: {
  invoice: Invoice; editable: boolean; onEdit: () => void; onCancel: () => void; onDelete: () => void; busy: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" aria-label="More invoice actions"><Pencil size={14} /> More</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {editable && (
          <DropdownMenuItem onClick={onEdit}><Pencil size={13} /> Edit</DropdownMenuItem>
        )}
        {invoice.status !== 'CANCELLED' && invoice.status !== 'DRAFT' && (
          <DropdownMenuItem onClick={onCancel}><Ban size={13} /> {busy ? 'Cancelling…' : 'Cancel invoice'}</DropdownMenuItem>
        )}
        {invoice.status !== 'CANCELLED' && (
          <DropdownMenuItem className="text-red-600" onClick={onDelete}><Trash2 size={13} /> Delete</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
