import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save, ArrowLeft, Truck } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Label, FieldError } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/common';
import DocumentItemsPanel from '@/components/documents/DocumentItemsPanel';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { calculateGst, determineTaxType, type GstResult } from '@/lib/gst';
import { formatMoney } from '@/lib/utils';
import { num, type CompanySnapshot, type Customer, type Invoice, type ProductLite } from '@/types/documents';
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

const invoiceSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  date: z.string().min(1, 'Date is required'),
  dueDate: z.string().optional(),
  isDraft: z.boolean().default(false),
  pricesIncludeTax: z.boolean().default(false),
  paymentTerms: z.string().optional(),
  transportDetails: z.string().optional(),
  vehicleNumber: z.string().optional(),
  freight: z.coerce.number().min(0).default(0),
  freightGstRate: z.coerce.number().min(0).max(100).default(0),
  roundOff: z.boolean().default(true),
  notes: z.string().optional(),
  terms: z.string().optional(),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
});

type InvoiceForm = z.infer<typeof invoiceSchema>;

function emptyForm(): InvoiceForm {
  return {
    customerId: '',
    date: new Date().toISOString().slice(0, 10),
    dueDate: '',
    isDraft: false,
    pricesIncludeTax: false,
    paymentTerms: '',
    transportDetails: '',
    vehicleNumber: '',
    freight: 0,
    freightGstRate: 0,
    roundOff: true,
    notes: '',
    terms: '',
    items: [{ productId: null, name: '', description: '', hsnSac: '', unit: 'NOS', quantity: 1, rate: 0, discountPct: 0, discountAmt: 0, gstRate: 18 }],
  };
}

export default function InvoiceEditorPage() {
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
    queryKey: ['invoice', id],
    queryFn: () => api.get<Invoice>(`/invoices/${id}`),
    enabled: editing,
  });

  const form = useForm<InvoiceForm>({ resolver: zodResolver(invoiceSchema), defaultValues: emptyForm() });

  // Load existing values exactly once per invoice (refetches never wipe edits).
  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (editing && existing && loadedRef.current !== existing.id) {
      loadedRef.current = existing.id;
      form.reset({
        customerId: existing.customerId,
        date: existing.date.slice(0, 10),
        dueDate: existing.dueDate?.slice(0, 10) ?? '',
        isDraft: existing.status === 'DRAFT',
        pricesIncludeTax: existing.pricesIncludeTax,
        paymentTerms: existing.paymentTerms ?? '',
        transportDetails: existing.transportDetails ?? '',
        vehicleNumber: existing.vehicleNumber ?? '',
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
    mutationFn: (values: InvoiceForm) => {
      const payload = {
        customerId: values.customerId,
        date: values.date,
        dueDate: values.dueDate || null,
        status: values.isDraft ? 'DRAFT' : 'UNPAID',
        pricesIncludeTax: values.pricesIncludeTax,
        paymentTerms: values.paymentTerms || null,
        transportDetails: values.transportDetails || null,
        vehicleNumber: values.vehicleNumber || null,
        freight: values.freight,
        freightGstRate: values.freightGstRate,
        roundOff: values.roundOff,
        notes: values.notes || null,
        terms: values.terms || null,
        items: values.items.map((it) => ({ ...it, productId: it.productId || null })),
      };
      return editing ? api.put<Invoice>(`/invoices/${id}`, payload) : api.post<Invoice>('/invoices', payload);
    },
    onSuccess: (saved) => {
      toast.success(`${saved.number} saved`);
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/invoices/${saved.id}`);
    },
    onError: (e) => toast.error('Could not save invoice', (e as ApiError).message),
  });

  const err = form.formState.errors;
  const previewDoc = {
    title: 'TAX INVOICE',
    number: existing?.number ?? 'INV-… (auto)',
    date: form.getValues('date') || new Date(),
    meta: [
      ...(watched.dueDate ? [{ label: 'Due Date', value: new Date(watched.dueDate).toLocaleDateString('en-IN') }] : []),
      ...(watched.paymentTerms ? [{ label: 'Terms', value: watched.paymentTerms }] : []),
    ],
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
        title={editing ? `Edit ${existing?.number ?? 'invoice'}` : 'New Tax Invoice'}
        description="Saved invoices start as Unpaid — record receipts to allocate payments against them."
        actions={
          <>
            <Link to="/invoices"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <Button onClick={submit} disabled={save.isPending}><Save size={15} /> {save.isPending ? 'Saving…' : 'Save invoice'}</Button>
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
                <Label>Invoice Date *</Label>
                <Input type="date" {...form.register('date')} />
                <FieldError message={err.date?.message} />
              </div>
              <div>
                <Label>Due Date</Label>
                <Input type="date" {...form.register('dueDate')} />
              </div>
              <div className="sm:col-span-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" {...form.register('isDraft')} /> Save as draft (not yet due for collection)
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
                <Label>Payment Terms</Label>
                <Input placeholder="Net 15 days / 50% advance…" {...form.register('paymentTerms')} />
              </div>
              <div className="grid grid-cols-[auto_1fr] gap-2 rounded border border-slate-100 p-2 dark:border-slate-700">
                <Truck size={14} className="mt-2 text-slate-400" />
                <div className="space-y-2">
                  <Input placeholder="Transport details (transporter, LR no…)" {...form.register('transportDetails')} />
                  <Input placeholder="Vehicle number" {...form.register('vehicleNumber')} />
                </div>
              </div>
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
