import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save, ArrowLeft, Trash2, Plus, Info } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, Select, Label, FieldError } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/common';
import { Table, THead, TBody, TR, TH, TD } from '@/components/ui/table';
import { calculateGst, determineTaxType, type GstResult } from '@/lib/gst';
import { formatMoney } from '@/lib/utils';
import { num, type CompanySnapshot, type CreditNote, type Customer, type Invoice } from '@/types/documents';
import { toast } from '@/store/toasts';

const itemSchema = z.object({
  name: z.string().min(1, 'Required'),
  hsnSac: z.string().optional(),
  unit: z.string().default('NOS'),
  quantity: z.coerce.number().positive('Qty > 0'),
  rate: z.coerce.number().min(0),
  gstRate: z.coerce.number().min(0).max(100).default(0),
});

const cnFormSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  invoiceId: z.string().optional(),
  date: z.string().min(1, 'Date is required'),
  reason: z.string().optional(),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
});

type CnForm = z.infer<typeof cnFormSchema>;

function emptyForm(): CnForm {
  return {
    customerId: '',
    invoiceId: '',
    date: new Date().toISOString().slice(0, 10),
    reason: '',
    items: [{ name: '', hsnSac: '', unit: 'NOS', quantity: 1, rate: 0, gstRate: 18 }],
  };
}

export default function CreditNoteEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const editing = Boolean(id);

  const { data: customers } = useQuery({
    queryKey: ['customers', 'all'],
    queryFn: () => api.get<{ items: Customer[] }>('/customers?limit=100&sort=name&order=asc'),
  });
  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get<CompanySnapshot>('/company'),
  });
  const { data: existing } = useQuery({
    queryKey: ['credit-note', id],
    queryFn: () => api.get<CreditNote>(`/credit-notes/${id}`),
    enabled: editing,
  });
  // All invoices (capped at 100) — creditable ones are filtered client-side.
  const { data: invoices } = useQuery({
    queryKey: ['invoices', 'all'],
    queryFn: () => api.get<{ items: Invoice[] }>('/invoices?limit=100&sort=date&order=desc'),
  });

  const form = useForm<CnForm>({ resolver: zodResolver(cnFormSchema), defaultValues: emptyForm() });

  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (editing && existing && loadedRef.current !== existing.id) {
      loadedRef.current = existing.id;
      form.reset({
        customerId: existing.customerId,
        invoiceId: existing.invoiceId ?? '',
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

  const customerId = form.watch('customerId');
  const selectedCustomer = customers?.items.find((c) => c.id === customerId);

  // Invoices of this customer with an outstanding balance (CANCELLED/DRAFT excluded).
  const creditableInvoices = useMemo(
    () => (invoices?.items ?? []).filter(
      (inv) => inv.customerId === customerId
        && num(inv.balanceDue) > 0
        && !['CANCELLED', 'DRAFT', 'PAID'].includes(inv.status),
    ),
    [invoices, customerId],
  );

  const taxType = useMemo(
    () => determineTaxType(company?.stateCode, selectedCustomer?.stateCode),
    [company?.stateCode, selectedCustomer?.stateCode],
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
    mutationFn: (values: CnForm) => {
      const payload = {
        customerId: values.customerId,
        invoiceId: values.invoiceId || null,
        date: values.date,
        reason: values.reason || null,
        roundOff: true,
        items: values.items,
      };
      return editing ? api.put<CreditNote>(`/credit-notes/${id}`, payload) : api.post<CreditNote>('/credit-notes', payload);
    },
    onSuccess: (saved) => {
      toast.success(`${saved.number} saved`);
      qc.invalidateQueries({ queryKey: ['credit-notes'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/credit-notes/${saved.id}`);
    },
    onError: (e) => toast.error('Could not save credit note', (e as ApiError).message),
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

  const selectedInvoiceId = form.watch('invoiceId');
  const selectedInvoice = invoices?.items.find((inv) => inv.id === selectedInvoiceId);

  const submit = form.handleSubmit(
    (values) => save.mutate(values),
    () => toast.error('Check the form', 'Fix the highlighted fields before saving.'),
  );

  return (
    <div>
      <PageHeader
        title={editing ? `Edit ${existing?.number ?? 'credit note'}` : 'New Credit Note'}
        description="Crediting against an invoice automatically reduces its balance due."
        actions={
          <>
            <Link to="/credit-notes"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <Button onClick={submit} disabled={save.isPending}><Save size={15} /> {save.isPending ? 'Saving…' : 'Save credit note'}</Button>
          </>
        }
      />

      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Customer *</Label>
              <Select {...form.register('customerId')}>
                <option value="">— Select customer —</option>
                {customers?.items.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.stateCode ? ` (${c.stateCode})` : ''}</option>
                ))}
              </Select>
              <FieldError message={err.customerId?.message} />
            </div>
            <div>
              <Label>Against invoice</Label>
              <Select {...form.register('invoiceId')}>
                <option value="">— Standalone (no invoice) —</option>
                {creditableInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>{inv.number} · balance {formatMoney(num(inv.balanceDue))}</option>
                ))}
              </Select>
              {selectedInvoice && (
                <p className={`mt-1 text-[11px] ${Number(gst.grandTotal) > num(selectedInvoice.balanceDue) ? 'text-red-600' : 'text-slate-400'}`}>
                  {Number(gst.grandTotal) > num(selectedInvoice.balanceDue)
                    ? `Credit exceeds this invoice's balance of ${formatMoney(num(selectedInvoice.balanceDue))}`
                    : `Balance after credit: ${formatMoney(num(selectedInvoice.balanceDue) - Number(gst.grandTotal))}`}
                </p>
              )}
            </div>
            <div>
              <Label>Credit Note Date *</Label>
              <Input type="date" {...form.register('date')} />
              <FieldError message={err.date?.message} />
            </div>
          </div>
          <div className="mt-3">
            <Label>Reason</Label>
            <Input placeholder="Why is this credit being issued?" {...form.register('reason')} />
          </div>
        </div>

        {selectedCustomer && (
          <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-200">
            <Info size={14} />
            {taxType === 'INTRA_STATE' ? 'CGST + SGST (intra-state)' : taxType === 'INTER_STATE' ? 'IGST (inter-state)' : 'No GST'} — mirror of the invoice's tax treatment.
          </div>
        )}

        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-700">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Items being credited</h2>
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
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">Credit Total</span>
              <span className="text-lg font-bold text-red-600">{formatMoney(gst.grandTotal)}</span>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
