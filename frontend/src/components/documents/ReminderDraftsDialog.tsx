import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, Loader2, MessageCircle, RefreshCw, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { toast } from '@/store/toasts';
import { formatDate, formatMoney } from '@/lib/utils';

interface Draft {
  invoiceId: string;
  number: string;
  customerName: string;
  contactName: string | null;
  mobile: string | null;
  balanceDue: number;
  dueDate: string | null;
  daysOverdue: number;
  message: string;
  source: 'ai' | 'template';
}

interface ReminderResponse {
  drafts: Draft[];
  language: 'EN' | 'HINGLISH';
  aiUsed: boolean;
  aiConfigured: boolean;
  generatedAt: string;
}

type Language = 'EN' | 'HINGLISH';

export function whatsappLink(mobile: string | null, message: string): string | null {
  if (!mobile) return null;
  const digits = mobile.replace(/\D/g, '');
  if (!digits) return null;
  const withCountry = digits.length === 10 ? `91${digits}` : digits.startsWith('0') ? `91${digits.slice(1)}` : digits;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(label);
  } catch {
    toast.error('Could not copy', 'Your browser blocked clipboard access.');
  }
}

/**
 * Payment reminder drafts for overdue invoices. Works with or without an AI
 * key: the backend returns rule-based drafts when no provider is configured.
 */
export default function ReminderDraftsDialog({
  open,
  onClose,
  invoiceIds,
}: {
  open: boolean;
  onClose: () => void;
  invoiceIds?: string[];
}) {
  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<{ aiLanguage?: string }>('/settings'),
    enabled: open,
  });
  const [language, setLanguage] = useState<Language | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});

  const idsKey = (invoiceIds ?? []).join(',');
  const preferred: Language = settings.data?.aiLanguage === 'HINGLISH' ? 'HINGLISH' : 'EN';
  const activeLanguage: Language = language ?? preferred;

  // Re-seed the language each time the dialog opens (or targets change).
  useEffect(() => {
    if (open) setLanguage(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, idsKey]);

  // Wait for the saved preference before spending a request on a language.
  useEffect(() => {
    if (open && language === null && settings.isFetched) setLanguage(preferred);
  }, [open, language, settings.isFetched, preferred]);

  const generate = useMutation({
    mutationFn: (lang: Language) =>
      api.post<ReminderResponse>('/ai/reminders', {
        language: lang,
        ...(invoiceIds?.length ? { invoiceIds } : {}),
      }),
    onSuccess: (data) => {
      setMessages(Object.fromEntries(data.drafts.map((d) => [d.invoiceId, d.message])));
    },
    onError: (e) => toast.error('Could not draft reminders', (e as ApiError).message),
  });

  useEffect(() => {
    if (open && language !== null) generate.mutate(language);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, language, idsKey]);

  const changeLanguage = (next: Language) => {
    if (next === activeLanguage) return;
    setLanguage(next);
  };

  const drafts = generate.data?.drafts ?? [];
  const sourceBadge = useMemo(() => {
    if (!generate.data) return null;
    return generate.data.aiUsed
      ? { label: 'AI written', className: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-200' }
      : { label: 'Smart templates', className: 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300' };
  }, [generate.data]);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        className="max-w-2xl"
        title="Payment reminder drafts"
        description="Polite, ready-to-send messages for overdue invoices. Edit before sending."
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-md border border-slate-300 dark:border-slate-600">
            {([['EN', 'English'], ['HINGLISH', 'Hinglish']] as [Language, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => changeLanguage(key)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeLanguage === key
                    ? 'bg-blue-600 text-white'
                    : 'bg-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {sourceBadge && (
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${sourceBadge.className}`}>
              <Sparkles size={11} /> {sourceBadge.label}
            </span>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() => generate.mutate(activeLanguage)}
            disabled={generate.isPending}
          >
            {generate.isPending ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            {generate.isPending ? 'Drafting…' : 'Regenerate'}
          </Button>
        </div>

        {generate.isPending && drafts.length === 0 && (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-700/60" />
            ))}
          </div>
        )}

        {generate.isError && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-900/20 dark:text-red-200">
            {(generate.error as ApiError)?.message || 'Could not draft reminders.'}
            <Button size="sm" variant="outline" className="ml-3" onClick={() => generate.mutate(activeLanguage)}>
              Try again
            </Button>
          </div>
        )}

        {!generate.isPending && !generate.isError && drafts.length === 0 && (
          <p className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
            No overdue invoices right now — nothing to chase.
          </p>
        )}

        <div className="space-y-3">
          {drafts.map((draft) => {
            const value = messages[draft.invoiceId] ?? draft.message;
            const wa = whatsappLink(draft.mobile, value);
            return (
              <div key={draft.invoiceId} className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
                <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <Link
                    to={`/invoices/${draft.invoiceId}`}
                    className="font-semibold text-slate-800 hover:text-blue-600 hover:underline dark:text-slate-100"
                  >
                    {draft.number}
                  </Link>
                  <span className="min-w-0 flex-1 truncate text-slate-500 dark:text-slate-400">{draft.customerName}</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">{formatMoney(draft.balanceDue)}</span>
                  <span className="text-xs text-slate-400">
                    {draft.daysOverdue > 0
                      ? `${draft.daysOverdue} day${draft.daysOverdue === 1 ? '' : 's'} overdue`
                      : `due ${formatDate(draft.dueDate ?? undefined)}`}
                  </span>
                </div>
                <Textarea
                  rows={7}
                  value={value}
                  onChange={(e) => setMessages((m) => ({ ...m, [draft.invoiceId]: e.target.value }))}
                  className="text-[13px] leading-relaxed"
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => copyText(value, `${draft.number} reminder copied`)}>
                    <Copy size={13} /> Copy
                  </Button>
                  {wa ? (
                    <a href={wa} target="_blank" rel="noreferrer">
                      <Button size="sm" variant="success">
                        <MessageCircle size={13} /> WhatsApp
                      </Button>
                    </a>
                  ) : (
                    <span className="text-[11px] text-slate-400">No mobile number saved for this customer</span>
                  )}
                  <span className="ml-auto text-[11px] text-slate-400">
                    {draft.source === 'ai' ? 'AI draft' : 'Template draft'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <DialogFooter>
          {drafts.length > 1 && (
            <Button
              variant="outline"
              onClick={() =>
                copyText(
                  drafts.map((d) => `${d.number} — ${d.customerName}\n${messages[d.invoiceId] ?? d.message}`).join('\n\n---\n\n'),
                  'All reminder drafts copied',
                )
              }
            >
              <Copy size={14} /> Copy all
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
