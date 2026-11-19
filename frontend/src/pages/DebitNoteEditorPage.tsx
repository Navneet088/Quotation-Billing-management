import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save, ArrowLeft, Trash2, Plus, Info } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input, Select, Label, FieldError } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/common';
import { Table, THead, TBody, TR, TH, TD } from '@/components/ui/table';
import { calculateGst, determineTaxType, type GstResult } from '@/lib/gst';
import { formatMoney } from '@/lib/utils';
import { num, type CompanySnapshot, type DebitNote } from '@/types/documents';
import type { Supplier } from '@/pages/SuppliersPage';
import { toast } from '@/store/toasts';

const itemSchema = z.object({
  name: z.string().min(1, 'Required'),
  hsnSac: z.string().optional(),
  unit: z.string().default('NOS'),
  quantity: z.coerce.number().positive('Qty > 0'),
  rate: z.coerce.number().min(0),
  gstRate: z.coerce.number().min(0).max(100).default(0),
});

const dbnFormSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  date: z.string().min(1, 'Date is required'),
  reason: z.string().optional(),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
});

type DbnForm = z.infer<typeof dbnFormSchema>;

function emptyForm(): DbnForm {
  return {
    supplierId: '',
    date: new Date().toISOString().slice(0, 10),
    reason: '',
    items: [{ name: '', hsnSac: '', unit: 'NOS', quantity: 1, rate: 0, gstRate: 18 }],
  };
}

export default function DebitNoteEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const editing = Boolean(id);

  const { data: suppliers } = useQuery({
    queryKey: ['suppliers', 'all'],
    queryFn: () => api.get<{ items: Supplier[] }>('/suppliers?limit=100&sort=name&order=asc'),
  });
  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get<CompanySnapshot>('/company'),
  });
  const { data: existing } = useQuery({
    queryKey: ['debit-note', id],
    queryFn: () => api.get<DebitNote>(`/debit-notes/${id}`),
    enabled: editing,
  });

  const form = useForm<DbnForm>({ resolver: zodResolver(dbnFormSchema), defaultValues: emptyForm() });

  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (editing && existing && loadedRef.current !== existing.id) {
      loadedRef.current = existing.id;
      form.reset({
        supplierId: existing.supplierId,
        date: existing.date.slice(0, 10),
        reason: existing.reason ?? '',
        items: existing.items.map((it) => ({
          name: it.name,
          hsnSac: it.hsnSac ?? '',
          unit: it.unit ?? 'NOS',
          quantity: num(it.quantity),
          rate: num(it.rate),
          gstRate: num(it.gstRate),
        })),
      });
    }
  }, [editing, existing, form]);

  const supplierId = form.watch('supplierId');
  const selectedSupplier = suppliers?.items.find((s) => s.id === supplierId);

  const taxType = useMemo(
    () => determineTaxType(company?.stateCode, selectedSupplier?.stateCode),
    [company?.stateCode, selectedSupplier?.stateCode],
  );

  const watchedItems = form.watch('items') ?? [];
  const gst: GstResult = useMemo(
    () =>
      calculateGst({
        items: watchedItems.map((it) => ({
          quantity: num(it?.quantity),
          rate: num(it?.rate),
          discountPct: 0,
          discountAmt: 0,
          gstRate: num(it?.gstRate),
        })),
        taxType,
        pricesIncludeTax: false,
        roundOff: true,
      }),
    [watchedItems, taxType],
  );

  const save = useMutation({
    mutationFn: (values: DbnForm) => {
      const payload = {
        supplierId: values.supplierId,
        date: values.date,
        reason: values.reason || null,
        roundOff: true,
        items: values.items,
      };
      return editing ? api.put<DebitNote>(`/debit-notes/${id}`, payload) : api.post<DebitNote>('/debit-notes', payload);
    },
    onSuccess: (saved) => {
      toast.success(`${saved.number} saved`);
      qc.invalidateQueries({ queryKey: ['debit-notes'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/debit-notes/${saved.id}`);
    },
    onError: (e) => toast.error('Could not save debit note', (e as ApiError).message),
  });

  const err = form.formState.errors;
  const addItem = () => {
    const current = form.getValues('items');
    form.setValue('items', [...current, { name: '', hsnSac: '', unit: 'NOS', quantity: 1, rate: 0, gstRate: 18 }], { shouldValidate: false });
  };
  const removeItem = (index: number) => {
    const current = form.getValues('items');
    form.setValue('items', current.filter((_, i) => i !== index), { shouldValidate: true });
  };

  const submit = form.handleSubmit(
    (values) => save.mutate(values),
    () => toast.error('Check the form', 'Fix the highlighted fields before saving.'),
  );

  return (
    <div>
      <PageHeader
        title={editing ? `Edit ${existing?.number ?? 'debit note'}` : 'New Debit Note'}
        description="Value you are recovering from a supplier — recorded in the supplier ledger."
        actions={
          <>
            <Link to="/debit-notes"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <Button onClick={submit} disabled={save.isPending}><Save size={15} /> {save.isPending ? 'Saving…' : 'Save debit note'}</Button>
          </>
        }
      />

      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Supplier *</Label>
              <Select {...form.register('supplierId')}>
                <option value="">— Select supplier —</option>
                {suppliers?.items.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}{s.stateCode ? ` (${s.stateCode})` : ''}</option>
                ))}
              </Select>
              <FieldError message={err.supplierId?.message} />
            </div>
            <div>
              <Label>Debit Note Date *</Label>
              <Input type="date" {...form.register('date')} />
              <FieldError message={err.date?.message} />
            </div>
            <div>
              <Label>Reason</Label>
              <Input placeholder="Why is this debit being raised?" {...form.register('reason')} />
            </div>
          </div>
        </div>

        {selectedSupplier && (
          <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-200">
            <Info size={14} />
            {taxType === 'INTRA_STATE' ? 'CGST + SGST (intra-state)' : taxType === 'INTER_STATE' ? 'IGST (inter-state)' : 'No GST'} — based on your state and the supplier's state.
          </div>
        )}

        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-700">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Items being debited</h2>
            <Button type="button" size="sm" variant="outline" onClick={addItem}><Plus size={13} /> Add item</Button>
          </div>
          {typeof err.items?.message === 'string' && (
            <p className="px-4 pt-2 text-xs text-red-600">{err.items.message}</p>
          )}
          <Table>
            <THead>
              <TR>
                <TH className="w-8">#</TH>
                <TH>Item name *</TH>
                <TH className="w-28">HSN/SAC</TH>
                <TH className="w-24">Unit</TH>
                <TH className="w-24 text-right">Qty *</TH>
                <TH className="w-32 text-right">Rate *</TH>
                <TH className="w-24 text-right">GST %</TH>
                <TH className="w-32 text-right">Line total</TH>
                <TH className="w-10"></TH>
              </TR>
            </THead>
            <TBody>
              {watchedItems.map((it, i) => (
                <TR key={i}>
                  <TD className="text-xs text-slate-400">{i + 1}</TD>
                  <TD>
                    <Input {...form.register(`items.${i}.name` as const)} placeholder="Item name" />
                    {err.items?.[i]?.name && <p className="mt-0.5 text-[11px] text-red-600">{err.items[i]?.name?.message}</p>}
                  </TD>
                  <TD><Input {...form.register(`items.${i}.hsnSac` as const)} placeholder="HSN/SAC" /></TD>
                  <TD>
                    <Select {...form.register(`items.${i}.unit` as const)}>
                      {['NOS', 'PCS', 'KGS', 'BOX', 'SET', 'MTR', 'LTR', 'BAG'].map((u) => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </Select>
                  </TD>
                  <TD>
                    <Input type="number" min="0" step="0.001" className="text-right" {...form.register(`items.${i}.quantity` as const)} />
                    {err.items?.[i]?.quantity && <p className="mt-0.5 text-[11px] text-red-600">{err.items[i]?.quantity?.message}</p>}
                  </TD>
                  <TD><Input type="number" min="0" step="0.01" className="text-right" {...form.register(`items.${i}.rate` as const)} /></TD>
                  <TD><Input type="number" min="0" max="100" step="0.01" className="text-right" {...form.register(`items.${i}.gstRate` as const)} /></TD>
                  <TD className="text-right text-sm font-medium">{formatMoney(gst.items[i]?.total ?? 0)}</TD>
                  <TD>
                    <Button type="button" size="icon" variant="ghost" disabled={watchedItems.length <= 1} onClick={() => removeItem(i)} aria-label={`Remove item ${i + 1}`}>
                      <Trash2 size={14} className="text-red-500" />
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid grid-cols-2 gap-y-1 text-xs text-slate-500">
              <span>Taxable</span><span className="text-right font-medium text-slate-700 dark:text-slate-200">{formatMoney(gst.taxableTotal)}</span>
              {taxType === 'INTRA_STATE' ? (<>
                <span>CGST</span><span className="text-right">{formatMoney(gst.cgstTotal)}</span>
                <span>SGST</span><span className="text-right">{formatMoney(gst.sgstTotal)}</span>
              </>) : taxType === 'INTER_STATE' ? (
                <><span>IGST</span><span className="text-right">{formatMoney(gst.igstTotal)}</span></>
              ) : null}
            </div>
            <div className="flex items-center justify-end gap-3 sm:border-l sm:border-slate-100 sm:pl-4 dark:sm:border-slate-700">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">Debit Total</span>
              <span className="text-lg font-bold text-red-600">{formatMoney(gst.grandTotal)}</span>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
