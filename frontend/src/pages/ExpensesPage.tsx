import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Wallet, Plus, Search, ChevronLeft, ChevronRight, Trash2, Pencil, Paperclip,
} from 'lucide-react';
import { api, ApiError, ApiList } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, Select, Textarea, Label } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Table, THead, TBody, TR, TH, TD, TableSkeleton } from '@/components/ui/table';
import { formatMoney, formatNumber, formatDate } from '@/lib/utils';
import { num, type Expense } from '@/types/documents';
import type { Supplier } from '@/pages/SuppliersPage';
import { toast } from '@/store/toasts';

const MODES = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER'] as const;
const CATEGORIES = [
  'Office Rent', 'Salaries', 'Utilities', 'Travel', 'Marketing',
  'Software & Subscriptions', 'Repairs & Maintenance', 'Raw Materials', 'Freight & Transport', 'Other',
];

interface ExpenseFormState {
  id?: string;
  date: string;
  category: string;
  description: string;
  amount: string;
  gstAmount: string;
  mode: string;
  supplierId: string;
  reference: string;
  existingAttachment?: string | null;
}

function blankForm(): ExpenseFormState {
  return {
    date: new Date().toISOString().slice(0, 10),
    category: '',
    description: '',
    amount: '',
    gstAmount: '0',
    mode: 'CASH',
    supplierId: '',
    reference: '',
  };
}

export default function ExpensesPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const category = params.get('category') ?? '';
  const page = Number(params.get('page') ?? '1');
  const [editing, setEditing] = useState<ExpenseFormState | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      p.delete('page');
      return p;
    });

  const query = new URLSearchParams({ page: String(page), limit: '10', sort: 'date', order: 'desc', ...(search ? { q: search } : {}), ...(category ? { category } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ['expenses', query.toString()],
    queryFn: () => api.get<ApiList<Expense>>(`/expenses?${query.toString()}`),
  });
  const { data: suppliers } = useQuery({
    queryKey: ['suppliers', 'all'],
    queryFn: () => api.get<{ items: Supplier[] }>('/suppliers?limit=100&sort=name&order=asc'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['expenses'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const save = useMutation({
    mutationFn: (form: ExpenseFormState) => {
      const fd = new FormData();
      fd.set('date', form.date);
      fd.set('category', form.category);
      fd.set('description', form.description);
      fd.set('amount', form.amount);
      fd.set('gstAmount', form.gstAmount || '0');
      fd.set('mode', form.mode);
      fd.set('supplierId', form.supplierId);
      fd.set('reference', form.reference);
      const file = fileRef.current?.files?.[0];
      if (file) fd.set('attachment', file);
      return form.id
        ? api.putForm<Expense>(`/expenses/${form.id}`, fd)
        : api.postForm<Expense>('/expenses', fd);
    },
    onSuccess: (saved) => {
      toast.success(saved.id ? 'Expense saved' : 'Expense recorded');
      setEditing(null);
      invalidate();
    },
    onError: (e) => toast.error('Could not save expense', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ deleted?: boolean }>(`/expenses/${id}`),
    onSuccess: () => {
      toast.success('Expense deleted');
      setDeleting(null);
      invalidate();
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(null);
    },
  });

  const openEdit = (expense?: Expense) => {
    if (fileRef.current) fileRef.current.value = '';
    setEditing(expense ? {
      id: expense.id,
      date: expense.date.slice(0, 10),
      category: expense.category,
      description: expense.description ?? '',
      amount: String(num(expense.amount)),
      gstAmount: String(num(expense.gstAmount)),
      mode: expense.mode,
      supplierId: expense.supplierId ?? '',
      reference: expense.reference ?? '',
      existingAttachment: expense.attachmentPath ?? null,
    } : blankForm());
  };

  const setField = (key: keyof ExpenseFormState, value: string) =>
    setEditing((f) => (f ? { ...f, [key]: value } : f));

  const form = editing;
  const formAmount = Number(form?.amount ?? 0) || 0;

  return (
    <div>
      <PageHeader
        title="Expenses"
        description="Business spend with bill attachments — feeds the dashboard's expense totals."
        actions={
          <Button onClick={() => openEdit()}><Plus size={15} /> Record expense</Button>
        }
      />

      <div className="mb-3 flex items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-8"
            placeholder="Search category, description, reference…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setParam('q', e.target.value);
            }}
          />
        </div>
        <Select className="w-56" value={category} onChange={(e) => setParam('category', e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </Select>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
        {isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title={search || category ? 'No expenses match your filters' : 'No expenses recorded yet'}
            description={search || category ? 'Try changing the search term or category filter.' : 'Record business spend with the bill attached for your records.'}
            action={!(search || category) && (
              <Button onClick={() => openEdit()}><Plus size={15} /> Record expense</Button>
            )}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Date</TH>
                <TH>Category</TH>
                <TH>Description</TH>
                <TH>Supplier</TH>
                <TH>Mode</TH>
                <TH className="text-right">Amount</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {data.items.map((exp) => (
                <TR key={exp.id}>
                  <TD className="text-xs text-slate-500">{formatDate(exp.date)}</TD>
                  <TD className="text-sm font-medium">{exp.category}</TD>
                  <TD className="max-w-[220px] truncate text-xs text-slate-500" title={exp.description ?? undefined}>
                    {exp.description ?? '—'}
                  </TD>
                  <TD className="text-sm">{exp.supplier?.name ?? '—'}</TD>
                  <TD className="text-xs text-slate-500">{exp.mode.replace(/_/g, ' ')}</TD>
                  <TD className="text-right font-medium">{formatMoney(num(exp.amount))}</TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {exp.attachmentPath && (
                        <a href={api.downloadUrl(`/expenses/${exp.id}/attachment`)} target="_blank" rel="noreferrer"
                          className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label="View attachment">
                          <Paperclip size={14} />
                        </a>
                      )}
                      <Button size="icon" variant="ghost" aria-label={`Edit expense`} onClick={() => openEdit(exp)}>
                        <Pencil size={14} />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label={`Delete expense`} onClick={() => setDeleting(exp)}>
                        <Trash2 size={14} className="text-red-500" />
                      </Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-slate-700">
            <span>{formatNumber(data.total, 0)} expenses · page {data.page} of {data.pages}</span>
            <div className="flex gap-1">
              <Button size="icon" variant="outline" disabled={page <= 1}
                onClick={() => setParams((p) => { p.set('page', String(page - 1)); return p; })}>
                <ChevronLeft size={14} />
              </Button>
              <Button size="icon" variant="outline" disabled={page >= (data.pages ?? 1)}
                onClick={() => setParams((p) => { p.set('page', String(page + 1)); return p; })}>
                <ChevronRight size={14} />
              </Button>
            </div>
          </div>
        )}
      </div>

      <Dialog open={!!form} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent
          title={form?.id ? 'Edit expense' : 'Record expense'}
          description="The bill/receipt image or PDF can be attached for your records."
        >
          {form && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Date *</Label>
                  <Input type="date" value={form.date} onChange={(e) => setField('date', e.target.value)} />
                </div>
                <div>
                  <Label>Category *</Label>
                  <Select value={form.category} onChange={(e) => setField('category', e.target.value)}>
                    <option value="">— Select —</option>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Amount (₹) *</Label>
                  <Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setField('amount', e.target.value)} />
                </div>
                <div>
                  <Label>GST paid (₹)</Label>
                  <Input type="number" min="0" step="0.01" value={form.gstAmount} onChange={(e) => setField('gstAmount', e.target.value)} />
                </div>
                <div>
                  <Label>Payment mode</Label>
                  <Select value={form.mode} onChange={(e) => setField('mode', e.target.value)}>
                    {MODES.map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Supplier (optional)</Label>
                  <Select value={form.supplierId} onChange={(e) => setField('supplierId', e.target.value)}>
                    <option value="">— None —</option>
                    {suppliers?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </div>
                <div className="col-span-2">
                  <Label>Reference (bill no / voucher no)</Label>
                  <Input value={form.reference} onChange={(e) => setField('reference', e.target.value)} />
                </div>
                <div className="col-span-2">
                  <Label>Description</Label>
                  <Textarea rows={2} value={form.description} onChange={(e) => setField('description', e.target.value)} />
                </div>
                <div className="col-span-2">
                  <Label>Bill attachment (image or PDF)</Label>
                  {form.existingAttachment && (
                    <p className="mb-1 text-[11px] text-slate-400">
                      Current: <a href={api.downloadUrl(`/expenses/${form.id}/attachment`)} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">view attached bill</a> — choosing a new file replaces it.
                    </p>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                    className="block w-full text-xs text-slate-500 file:mr-3 file:rounded file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-blue-700 dark:file:bg-blue-900/40 dark:file:text-blue-300"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                <Button
                  onClick={() => {
                    if (!form.category) { toast.error('Category required'); return; }
                    if (!(formAmount > 0)) { toast.error('Amount must be greater than 0'); return; }
                    save.mutate(form);
                  }}
                  disabled={save.isPending}
                >
                  {save.isPending ? 'Saving…' : 'Save expense'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        title="Delete this expense?"
        message={`${deleting?.category} of ${deleting ? formatMoney(num(deleting.amount)) : ''} will be removed permanently, along with its attachment.`}
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
