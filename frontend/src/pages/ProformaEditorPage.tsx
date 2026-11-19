import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save, ArrowLeft } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Label, FieldError } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/common';
import DocumentItemsPanel from '@/components/documents/DocumentItemsPanel';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { calculateGst, determineTaxType, type GstResult } from '@/lib/gst';
import { formatMoney } from '@/lib/utils';
import { num, type CompanySnapshot, type Customer, type ProformaInvoice, type ProductLite } from '@/types/documents';
import { toast } from '@/store/toasts';

const itemSchema = z.object({
  productId: z.string().nullish(),
  name: z.string().min(1, 'Required'),
  description: z.string().optional(),
  hsnSac: z.string().optional(),
  unit: z.string().default('NOS'),
  quantity: z.coerce.number().positive('Qty > 0'),
  rate: z.coerce.number().min(0),
  discountPct: z.coerce.number().min(0).max(100).default(0),
  discountAmt: z.coerce.number().min(0).default(0),
  gstRate: z.coerce.number().min(0).max(100).default(0),
});

const proformaSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  date: z.string().min(1, 'Date is required'),
  validUntil: z.string().optional(),
  isDraft: z.boolean().default(true),
  pricesIncludeTax: z.boolean().default(false),
  freight: z.coerce.number().min(0).default(0),
  freightGstRate: z.coerce.number().min(0).max(100).default(0),
  roundOff: z.boolean().default(true),
  notes: z.string().optional(),
  terms: z.string().optional(),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
});

type ProformaForm = z.infer<typeof proformaSchema>;

function emptyForm(): ProformaForm {
  return {
    customerId: '',
    date: new Date().toISOString().slice(0, 10),
    validUntil: '',
    isDraft: true,
    pricesIncludeTax: false,
    freight: 0,
    freightGstRate: 0,
    roundOff: true,
    notes: '',
    terms: '',
    items: [{ productId: null, name: '', description: '', hsnSac: '', unit: 'NOS', quantity: 1, rate: 0, discountPct: 0, discountAmt: 0, gstRate: 18 }],
  };
}

export default function ProformaEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const editing = Boolean(id);

  const { data: customers } = useQuery({
    queryKey: ['customers', 'all'],
    queryFn: () => api.get<{ items: Customer[] }>('/customers?limit=100&sort=name&order=asc'),
  });
  const { data: products } = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => api.get<{ items: ProductLite[] }>('/products?limit=100&sort=name&order=asc'),
  });
  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get<CompanySnapshot>('/company'),
  });
  const { data: existing } = useQuery({
    queryKey: ['proforma-invoice', id],
    queryFn: () => api.get<ProformaInvoice>(`/proforma-invoices/${id}`),
    enabled: editing,
  });

  const form = useForm<ProformaForm>({ resolver: zodResolver(proformaSchema), defaultValues: emptyForm() });

  // Load existing values exactly once per proforma (refetches never wipe edits).
  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (editing && existing && loadedRef.current !== existing.id) {
      loadedRef.current = existing.id;
      form.reset({
        customerId: existing.customerId,
        date: existing.date.slice(0, 10),
        validUntil: existing.validUntil?.slice(0, 10) ?? '',
        isDraft: existing.status === 'DRAFT',
        pricesIncludeTax: existing.pricesIncludeTax,
        freight: num(existing.freight),
        freightGstRate: 0,
        roundOff: true,
        notes: existing.notes ?? '',
        terms: existing.terms ?? '',
        items: existing.items.map((it) => ({
          productId: it.productId ?? null,
          name: it.name,
          description: it.description ?? '',
          hsnSac: it.hsnSac ?? '',
          unit: it.unit ?? 'NOS',
          quantity: num(it.quantity),
          rate: num(it.rate),
          discountPct: num(it.discountPct),
          discountAmt: num(it.discountAmt),
          gstRate: num(it.gstRate),
        })),
      });
    }
  }, [editing, existing, form]);

  const watched = useWatch({ control: form.control });
  const items = watched.items ?? [];
  const selectedCustomer = customers?.items.find((c) => c.id === watched.customerId);

  const taxType = useMemo(
    () => determineTaxType(company?.stateCode, selectedCustomer?.stateCode),
    [company?.stateCode, selectedCustomer?.stateCode],
  );

  const gst: GstResult = useMemo(
    () =>
      calculateGst({
        items: items.map((it) => ({
          quantity: num(it?.quantity),
          rate: num(it?.rate),
          discountPct: num(it?.discountPct),
          discountAmt: num(it?.discountAmt),
          gstRate: num(it?.gstRate),
        })),
        taxType,
        pricesIncludeTax: Boolean(watched.pricesIncludeTax),
        freight: num(watched.freight),
        freightGstRate: num(watched.freightGstRate),
        roundOff: watched.roundOff !== false,
      }),
    [items, taxType, watched.pricesIncludeTax, watched.freight, watched.freightGstRate, watched.roundOff],
  );

  const save = useMutation({
    mutationFn: (values: ProformaForm) => {
      const payload = {
        customerId: values.customerId,
        date: values.date,
        validUntil: values.validUntil || null,
        status: values.isDraft ? 'DRAFT' : 'SENT',
        pricesIncludeTax: values.pricesIncludeTax,
        freight: values.freight,
        freightGstRate: values.freightGstRate,
        roundOff: values.roundOff,
        notes: values.notes || null,
        terms: values.terms || null,
        items: values.items.map((it) => ({ ...it, productId: it.productId || null })),
      };
      return editing ? api.put<ProformaInvoice>(`/proforma-invoices/${id}`, payload) : api.post<ProformaInvoice>('/proforma-invoices', payload);
    },
    onSuccess: (saved) => {
      toast.success(`${saved.number} saved`);
      qc.invalidateQueries({ queryKey: ['proforma-invoices'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/proforma-invoices/${saved.id}`);
    },
    onError: (e) => toast.error('Could not save proforma', (e as ApiError).message),
  });

  const err = form.formState.errors;
  const previewDoc = {
    title: 'PROFORMA INVOICE',
    number: existing?.number ?? 'PI-… (auto)',
    date: form.getValues('date') || new Date(),
    meta: watched.validUntil ? [{ label: 'Valid Until', value: new Date(watched.validUntil).toLocaleDateString('en-IN') }] : [],
    partyLabel: 'Bill To',
    party: {
      name: selectedCustomer?.name ?? existing?.customerSnapshot?.name ?? '',
      gstin: selectedCustomer?.gstin ?? null,
      address: selectedCustomer?.billingAddress ?? null,
      mobile: selectedCustomer?.mobile ?? null,
      email: selectedCustomer?.email ?? null,
    },
    placeOfSupply: selectedCustomer?.state ?? null,
    taxType,
    items: gst.items.map((g, i) => ({
      name: items[i]?.name ?? '', description: items[i]?.description ?? '', hsnSac: items[i]?.hsnSac ?? '',
      unit: items[i]?.unit ?? '', quantity: num(items[i]?.quantity), rate: num(items[i]?.rate),
      discountAmt: g.discountAmt, gstRate: g.gstRate, taxable: g.taxable, cgst: g.cgst, sgst: g.sgst,
      igst: g.igst, total: g.total,
    })),
    subtotal: gst.subtotal,
    discountTotal: gst.discountTotal,
    taxableTotal: gst.taxableTotal,
    cgstTotal: gst.cgstTotal,
    sgstTotal: gst.sgstTotal,
    igstTotal: gst.igstTotal,
    freight: gst.freight,
    roundOff: gst.roundOff,
    grandTotal: gst.grandTotal,
    notes: watched.notes ?? '',
    terms: watched.terms ?? '',
  };

  const submit = form.handleSubmit(
    (values) => save.mutate(values),
    () => toast.error('Check the form', 'Fix the highlighted fields before saving.'),
  );

  return (
    <div>
      <PageHeader
        title={editing ? `Edit ${existing?.number ?? 'proforma'}` : 'New Proforma Invoice'}
        description="A proforma shows the customer what the final invoice will look like — convert it to a tax invoice when they confirm."
        actions={
          <>
            <Link to="/proforma-invoices"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <Button onClick={submit} disabled={save.isPending}><Save size={15} /> {save.isPending ? 'Saving…' : 'Save proforma'}</Button>
          </>
        }
      />

      <form onSubmit={submit} className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_560px]">
        <div className="space-y-4">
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
                <Label>Proforma Date *</Label>
                <Input type="date" {...form.register('date')} />
                <FieldError message={err.date?.message} />
              </div>
              <div>
                <Label>Valid Until</Label>
                <Input type="date" {...form.register('validUntil')} />
              </div>
              <div className="sm:col-span-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" {...form.register('isDraft')} /> Save as draft (uncheck to mark as sent)
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" {...form.register('pricesIncludeTax')} /> Prices include GST
                </label>
                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                  {taxType === 'INTRA_STATE' ? 'CGST + SGST (intra-state)' : taxType === 'INTER_STATE' ? 'IGST (inter-state)' : 'No GST'}
                </span>
              </div>
            </div>
          </div>

          <DocumentItemsPanel control={form.control} errors={err} products={products?.items} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Freight / Other (₹)</Label>
                  <Input type="number" min="0" step="0.01" {...form.register('freight')} />
                </div>
                <div>
                  <Label>Freight GST %</Label>
                  <Input type="number" min="0" max="100" step="0.01" {...form.register('freightGstRate')} />
                </div>
                <div className="sm:col-span-2">
                  <label className="flex items-center gap-1.5 text-xs text-slate-500">
                    <input type="checkbox" {...form.register('roundOff')} /> Round off grand total
                  </label>
                </div>
              </div>
              <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-700">
                <div className="grid grid-cols-2 gap-y-1 text-xs text-slate-500">
                  <span>Subtotal</span><span className="text-right font-medium text-slate-700 dark:text-slate-200">{formatMoney(gst.subtotal)}</span>
                  {Number(gst.discountTotal) > 0 && (<><span>Discount</span><span className="text-right text-red-600">- {formatMoney(gst.discountTotal)}</span></>)}
                  <span>Taxable</span><span className="text-right font-medium text-slate-700 dark:text-slate-200">{formatMoney(gst.taxableTotal)}</span>
                  {taxType === 'INTRA_STATE' ? (<>
                    <span>CGST</span><span className="text-right">{formatMoney(gst.cgstTotal)}</span>
                    <span>SGST</span><span className="text-right">{formatMoney(gst.sgstTotal)}</span>
                  </>) : taxType === 'INTER_STATE' ? (
                    <><span>IGST</span><span className="text-right">{formatMoney(gst.igstTotal)}</span></>
                  ) : null}
                  <span className="pt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-50">Grand Total</span>
                  <span className="pt-1.5 text-right text-sm font-semibold text-blue-700 dark:text-blue-300">{formatMoney(gst.grandTotal)}</span>
                </div>
              </div>
            </div>
            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <div>
                <Label>Notes (printed on the document)</Label>
                <Textarea rows={2} {...form.register('notes')} />
              </div>
              <div>
                <Label>Terms &amp; Conditions</Label>
                <Textarea rows={2} placeholder="Leave blank to use your company defaults" {...form.register('terms')} />
              </div>
            </div>
          </div>
        </div>

        <div className="xl:sticky xl:top-4 xl:self-start">
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Live preview</div>
          <DocumentPreview doc={previewDoc} company={company ?? {}} />
        </div>
      </form>
    </div>
  );
}
