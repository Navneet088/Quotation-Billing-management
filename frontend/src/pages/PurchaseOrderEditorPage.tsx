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
import { num, type CompanySnapshot, type PurchaseOrder, type ProductLite } from '@/types/documents';
import type { Supplier } from '@/pages/SuppliersPage';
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

const poFormSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  date: z.string().min(1, 'Date is required'),
  expectedDelivery: z.string().optional(),
  freight: z.coerce.number().min(0).default(0),
  freightGstRate: z.coerce.number().min(0).max(100).default(0),
  roundOff: z.boolean().default(true),
  notes: z.string().optional(),
  terms: z.string().optional(),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
});

type PoForm = z.infer<typeof poFormSchema>;

function emptyForm(): PoForm {
  return {
    supplierId: '',
    date: new Date().toISOString().slice(0, 10),
    expectedDelivery: '',
    freight: 0,
    freightGstRate: 0,
    roundOff: true,
    notes: '',
    terms: '',
    items: [{ productId: null, name: '', description: '', hsnSac: '', unit: 'NOS', quantity: 1, rate: 0, discountPct: 0, discountAmt: 0, gstRate: 18 }],
  };
}

export default function PurchaseOrderEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const editing = Boolean(id);

  const { data: suppliers } = useQuery({
    queryKey: ['suppliers', 'all'],
    queryFn: () => api.get<{ items: Supplier[] }>('/suppliers?limit=100&sort=name&order=asc'),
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
    queryKey: ['purchase-order', id],
    queryFn: () => api.get<PurchaseOrder>(`/purchase-orders/${id}`),
    enabled: editing,
  });

  const form = useForm<PoForm>({ resolver: zodResolver(poFormSchema), defaultValues: emptyForm() });

  // Load existing values exactly once per PO (refetches never wipe edits).
  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (editing && existing && loadedRef.current !== existing.id) {
      loadedRef.current = existing.id;
      form.reset({
        supplierId: existing.supplierId,
        date: existing.date.slice(0, 10),
        expectedDelivery: existing.expectedDelivery?.slice(0, 10) ?? '',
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
  const selectedSupplier = suppliers?.items.find((s) => s.id === watched.supplierId);

  const taxType = useMemo(
    () => determineTaxType(company?.stateCode, selectedSupplier?.stateCode),
    [company?.stateCode, selectedSupplier?.stateCode],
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
        pricesIncludeTax: false,
        freight: num(watched.freight),
        freightGstRate: num(watched.freightGstRate),
        roundOff: watched.roundOff !== false,
      }),
    [items, taxType, watched.freight, watched.freightGstRate, watched.roundOff],
  );

  const save = useMutation({
    mutationFn: (values: PoForm) => {
      const payload = {
        supplierId: values.supplierId,
        date: values.date,
        expectedDelivery: values.expectedDelivery || null,
        freight: values.freight,
        freightGstRate: values.freightGstRate,
        roundOff: values.roundOff,
        notes: values.notes || null,
        terms: values.terms || null,
        items: values.items.map((it) => ({ ...it, productId: it.productId || null })),
      };
      return editing ? api.put<PurchaseOrder>(`/purchase-orders/${id}`, payload) : api.post<PurchaseOrder>('/purchase-orders', payload);
    },
    onSuccess: (saved) => {
      toast.success(`${saved.number} saved`);
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/purchase-orders/${saved.id}`);
    },
    onError: (e) => toast.error('Could not save purchase order', (e as ApiError).message),
  });

  const err = form.formState.errors;
  const previewDoc = {
    title: 'PURCHASE ORDER',
    number: existing?.number ?? 'PO-… (auto)',
    date: form.getValues('date') || new Date(),
    meta: watched.expectedDelivery ? [{ label: 'Expected Delivery', value: new Date(watched.expectedDelivery).toLocaleDateString('en-IN') }] : [],
    partyLabel: 'Supplier',
    party: {
      name: selectedSupplier?.name ?? existing?.supplierSnapshot?.name ?? '',
      gstin: selectedSupplier?.gstin ?? null,
      address: selectedSupplier?.address ?? null,
      mobile: selectedSupplier?.mobile ?? null,
      email: selectedSupplier?.email ?? null,
    },
    placeOfSupply: selectedSupplier?.state ?? null,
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
        title={editing ? `Edit ${existing?.number ?? 'purchase order'}` : 'New Purchase Order'}
        description="Raise an order against a supplier — it is created Open and can be closed or cancelled from its detail page."
        actions={
          <>
            <Link to="/purchase-orders"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <Button onClick={submit} disabled={save.isPending}><Save size={15} /> {save.isPending ? 'Saving…' : 'Save order'}</Button>
          </>
        }
      />

      <form onSubmit={submit} className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_560px]">
        <div className="space-y-4">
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
                <Label>Order Date *</Label>
                <Input type="date" {...form.register('date')} />
                <FieldError message={err.date?.message} />
              </div>
              <div>
                <Label>Expected Delivery</Label>
                <Input type="date" {...form.register('expectedDelivery')} />
              </div>
              <div className="sm:col-span-3 flex flex-wrap items-center text-xs text-slate-500">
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
