import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ThumbsUp, ThumbsDown, Loader2, FileText, CheckCircle2, XCircle } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { num, type Quotation } from '@/types/documents';
import { formatDate } from '@/lib/utils';
import { toast } from '@/store/toasts';
import { features } from '@/config/features';

/**
 * Public customer-facing quotation page (no auth — the token in the URL is the
 * credential). Lets the customer view the quote and accept / reject it.
 */
export default function PublicQuotationPage() {
  const { token = '' } = useParams();

  const { data: quotation, isLoading, error, refetch } = useQuery({
    queryKey: ['public-quotation', token],
    queryFn: () => api.get<Quotation>(`/public/quotations/${token}`),
    retry: false,
  });

  const respond = useMutation({
    mutationFn: (action: 'ACCEPT' | 'REJECT') => api.post<Quotation>(`/public/quotations/${token}/respond`, { action }),
    onSuccess: (q, action) => {
      toast.success(action === 'ACCEPT' ? 'Thank you! Quotation accepted.' : 'Quotation marked as rejected.');
      refetch();
    },
    onError: (e) => toast.error('Response failed', (e as ApiError).message),
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 text-slate-400">
        <Loader2 className="animate-spin" size={18} /> Loading quotation…
      </div>
    );
  }

  if (error || !quotation) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3">
        <FileText size={36} className="text-slate-300" />
        <p className="text-slate-500">This quotation link is invalid or has expired.</p>
        <a href="/" className={buttonVariants({ variant: 'outline' })}>Go to app</a>
      </div>
    );
  }

  const canRespond = !['CONVERTED'].includes(quotation.status) && !respond.isPending;

  return (
    <div className="min-h-screen py-6">
      <div className="mx-auto max-w-4xl animate-fade-up px-4">
        <DocumentPreview
          doc={{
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
          }}
          company={quotation.companySnapshot ?? {}}
        />

        <div className="card-surface mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
          {quotation.status === 'ACCEPTED' ? (
            <span className="flex items-center gap-2 text-sm font-medium text-emerald-700"><CheckCircle2 size={16} /> You accepted this quotation.</span>
          ) : quotation.status === 'REJECTED' ? (
            <span className="flex items-center gap-2 text-sm font-medium text-red-600"><XCircle size={16} /> You declined this quotation.</span>
          ) : quotation.status === 'CONVERTED' ? (
            <span className="text-sm text-slate-500">This quotation has been processed — an invoice will follow shortly.</span>
          ) : features.publicApproval ? (
            <>
              <span className="text-sm text-slate-500">Was this quotation acceptable to you?</span>
              <div className="flex gap-2">
                <Button variant="success" disabled={!canRespond} onClick={() => respond.mutate('ACCEPT')}>
                  <ThumbsUp size={14} /> Accept quotation
                </Button>
                <Button variant="outline" disabled={!canRespond} onClick={() => respond.mutate('REJECT')}>
                  <ThumbsDown size={14} /> Decline
                </Button>
              </div>
            </>
          ) : (
            <span className="text-sm text-slate-500">
              Please contact {quotation.companySnapshot?.name ?? 'us'} to accept or discuss this quotation.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
