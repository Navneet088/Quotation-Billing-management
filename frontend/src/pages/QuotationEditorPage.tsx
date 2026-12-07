import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save, ArrowLeft, Plus, Trash2, UserPlus } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Button } from '@/components/ui/button';
import Combobox from '@/components/ui/combobox';
import { Input, Select, Textarea, Label, FieldError } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { PageHeader } from '@/components/ui/common';
import DocumentItemsPanel from '@/components/documents/DocumentItemsPanel';
import DocumentPreview from '@/components/documents/DocumentPreview';
import { calculateGst, determineTaxType, type GstResult } from '@/lib/gst';
import { formatMoney } from '@/lib/utils';
import { num, type CompanySnapshot, type Customer, type ProductLite, type Quotation } from '@/types/documents';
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
  isOptional: z.coerce.boolean().default(false),
  includeInTotal: z.coerce.boolean().default(false),
});

const chargeSchema = z.object({
  name: z.string().min(1, 'Charge name is required'),
  amount: z.coerce.number().min(0).default(0),
  isTaxable: z.coerce.boolean().default(false),
  gstRate: z.coerce.number().min(0).max(100).default(0),
});

const quotationSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  date: z.string().min(1, 'Date is required'),
  validUntil: z.string().optional(),
  subject: z.string().optional(),
  projectName: z.string().optional(),
  referenceNumber: z.string().optional(),
  pricesIncludeTax: z.coerce.boolean().default(false),
  overallDiscountType: z.enum(['NONE', 'PERCENT', 'AMOUNT']).default('NONE'),
  overallDiscountValue: z.coerce.number().min(0).default(0),
  charges: z.array(chargeSchema).default([]),
  roundOff: z.coerce.boolean().default(true),
  notes: z.string().optional(),
  terms: z.string().optional(),
  paymentTerms: z.string().optional(),
  deliveryTimeline: z.string().optional(),
  warranty: z.string().optional(),
  additionalInstructions: z.string().optional(),
  pdfLanguage: z.enum(['EN', 'HI']).default('EN'),
  template: z.string().default('classic'),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
});

type QuotationForm = z.infer<typeof quotationSchema>;

function emptyForm(): QuotationForm {
  return {
    customerId: '',
    date: new Date().toISOString().slice(0, 10),
    validUntil: '',
    subject: '',
    projectName: '',
    referenceNumber: '',
    pricesIncludeTax: false,
    overallDiscountType: 'NONE',
    overallDiscountValue: 0,
    charges: [],
    roundOff: true,
    notes: '',
    terms: '',
    paymentTerms: '',
    deliveryTimeline: '',
    warranty: '',
    additionalInstructions: '',
    pdfLanguage: 'EN',
    template: 'classic',
    items: [{ productId: null, name: '', description: '', hsnSac: '', unit: 'NOS', quantity: 1, rate: 0, discountPct: 0, discountAmt: 0, gstRate: 18, isOptional: false, includeInTotal: false }],
  };
}

export default function QuotationEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const editing = Boolean(id);

  const { data: customers } = useQuery({
    queryKey: ['customers', 'all'],
    queryFn: () => api.get<{ items: Customer[] }>('/customers?limit=100&sort=name&order=asc'),
  });
  const { data: products } = useQuery({
    queryKey: ['products', 'all', 'active'],
    queryFn: () => api.get<{ items: ProductLite[] }>('/products?limit=100&sort=name&order=asc&active=true'),
  });
  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get<CompanySnapshot>('/company'),
  });
  const { data: templates } = useQuery({
    queryKey: ['templates'],
    queryFn: () => api.get<{ id: string; name: string; isActive: boolean }[]>('/templates'),
  });
  const { data: existing } = useQuery({
    queryKey: ['quotation', id],
    queryFn: () => api.get<Quotation>(`/quotations/${id}`),
    enabled: editing,
  });

  const form = useForm<QuotationForm>({ resolver: zodResolver(quotationSchema), defaultValues: emptyForm() });
  const chargesArray = useFieldArray({ control: form.control, name: 'charges' });

  // Inline client creation so a new quotation never needs a detour to the Customers page.
  const [clientOpen, setClientOpen] = useState(false);
  const [clientForm, setClientForm] = useState({ name: '', contactPerson: '', mobile: '', email: '', gstin: '', state: '', stateCode: '' });
  const createClient = useMutation({
    mutationFn: () =>
      api.post<Customer>('/customers', {
        ...clientForm,
        email: clientForm.email || undefined,
        gstin: clientForm.gstin || undefined,
        mobile: clientForm.mobile || undefined,
        gstRegistered: clientForm.gstin ? 'YES' : 'UNKNOWN',
      }),
    onSuccess: (created) => {
      toast.success(`Customer ${created.name} added`);
      qc.invalidateQueries({ queryKey: ['customers'] });
      form.setValue('customerId', created.id, { shouldDirty: true, shouldValidate: true });
      setClientOpen(false);
      setClientForm({ name: '', contactPerson: '', mobile: '', email: '', gstin: '', state: '', stateCode: '' });
    },
    onError: (e) => toast.error('Could not add customer', (e as ApiError).message),
  });

  // Load existing values exactly once per quotation (a refetch must never wipe user edits).
  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (editing && existing && loadedRef.current !== existing.id) {
      loadedRef.current = existing.id;
      const charges = (existing.charges ?? []).map((c) => ({
        name: c.name,
        amount: num(c.amount),
        isTaxable: Boolean(c.isTaxable),
        gstRate: num(c.gstRate),
      }));
      // Backwards compatibility: older quotations stored a single freight amount.
      if (charges.length === 0 && num(existing.freight) > 0) {
        charges.push({ name: 'Freight', amount: num(existing.freight), isTaxable: true, gstRate: 0 });
      }
      form.reset({
        customerId: existing.customerId,
        date: existing.date.slice(0, 10),
        validUntil: existing.validUntil?.slice(0, 10) ?? '',
        subject: existing.subject ?? '',
        projectName: existing.projectName ?? '',
        referenceNumber: existing.referenceNumber ?? '',
        pricesIncludeTax: existing.pricesIncludeTax,
        overallDiscountType: existing.overallDiscountType ?? 'NONE',
        overallDiscountValue: num(existing.overallDiscountValue),
        charges,
        roundOff: num(existing.roundOff) !== 0,
        notes: existing.notes ?? '',
        terms: existing.terms ?? '',
        paymentTerms: existing.paymentTerms ?? '',
        deliveryTimeline: existing.deliveryTimeline ?? '',
        warranty: existing.warranty ?? '',
        additionalInstructions: existing.additionalInstructions ?? '',
        pdfLanguage: existing.pdfLanguage ?? 'EN',
        template: (existing.template as QuotationForm['template']) ?? 'classic',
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
          isOptional: Boolean(it.isOptional),
          includeInTotal: it.isOptional ? Boolean(it.includeInTotal) : true,
        })),
      });
    }
  }, [editing, existing, form]);

  /** Company defaults apply only to a brand-new quotation, never to an edit. */
  const appliedDefaults = useRef(false);
  useEffect(() => {
    if (editing || appliedDefaults.current || !company) return;
    appliedDefaults.current = true;
    if (company.defaultTemplate) form.setValue('template', company.defaultTemplate);
    if (company.defaultPdfLanguage) form.setValue('pdfLanguage', company.defaultPdfLanguage === 'HI' ? 'HI' : 'EN');
  }, [editing, company, form]);

  // Live totals — watched values feed the same decimal-safe engine the backend uses.
  const watched = useWatch({ control: form.control });
  const customerId = watched.customerId;
  const customerOptions = useMemo(
    () => (customers?.items ?? []).map((c) => ({
      value: c.id,
      label: c.name,
      hint: c.stateCode ? `(${c.stateCode})` : undefined,
      keywords: `${c.mobile ?? ''} ${c.email ?? ''} ${c.gstin ?? ''}`,
    })),
    [customers],
  );
  const items = watched.items ?? [];
  const charges = watched.charges ?? [];

  const selectedCustomer = customers?.items.find((c) => c.id === customerId);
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
          isOptional: Boolean(it?.isOptional),
          includeInTotal: it?.includeInTotal !== false,
        })),
        taxType,
        pricesIncludeTax: Boolean(watched.pricesIncludeTax),
        charges: charges.map((c) => ({
          name: c?.name ?? '',
          amount: num(c?.amount),
          isTaxable: Boolean(c?.isTaxable),
          gstRate: num(c?.gstRate),
        })),
        overallDiscount: {
          type: (watched.overallDiscountType ?? 'NONE') as 'NONE' | 'PERCENT' | 'AMOUNT',
          value: num(watched.overallDiscountValue),
        },
        roundOff: watched.roundOff !== false,
      }),
    [items, charges, taxType, watched.pricesIncludeTax, watched.overallDiscountType, watched.overallDiscountValue, watched.roundOff],
  );

  const save = useMutation({
    mutationFn: (values: QuotationForm) => {
      const payload = {
        ...values,
        validUntil: values.validUntil || null,
        subject: values.subject || null,
        projectName: values.projectName || null,
        referenceNumber: values.referenceNumber || null,
        items: values.items.map((it) => ({ ...it, productId: it.productId || null })),
      };
      return editing ? api.put<Quotation>(`/quotations/${id}`, payload) : api.post<Quotation>('/quotations', payload);
    },
    onSuccess: (saved) => {
      toast.success(`${saved.number} saved`);
      // Seed the detail cache so the header/revision count is never stale on arrival.
      qc.setQueryData(['quotation', saved.id], saved);
      qc.invalidateQueries({ queryKey: ['quotations'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['quotation', saved.id, 'revisions'] });
      navigate(`/quotations/${saved.id}`);
    },
    onError: (e) => toast.error('Could not save quotation', (e as ApiError).message),
  });

  const err = form.formState.errors;
  const previewDoc = {
    title: 'QUOTATION',
    number: existing?.number ?? 'QT-… (auto)',
    date: form.getValues('date') || new Date(),
    meta: watched.validUntil ? [{ label: 'Valid Until', value: new Date(watched.validUntil).toLocaleDateString('en-IN') }] : [],
    partyLabel: 'Quotation For',
    party: {
      name: selectedCustomer?.name ?? existing?.customerSnapshot?.name ?? '',
      gstin: selectedCustomer?.gstin ?? null,
      address: selectedCustomer?.billingAddress ?? null,
      mobile: selectedCustomer?.mobile ?? null,
      email: selectedCustomer?.email ?? null,
    },
    placeOfSupply: selectedCustomer?.state ?? null,
    taxType,
    subject: watched.subject || null,
    projectName: watched.projectName || null,
    reference: watched.referenceNumber || null,
    items: gst.items.map((g, i) => ({
      name: items[i]?.name ?? '', description: items[i]?.description ?? '', hsnSac: items[i]?.hsnSac ?? '',
      unit: items[i]?.unit ?? '', quantity: num(items[i]?.quantity), rate: num(items[i]?.rate),
      discountAmt: g.discountAmt, overallDiscountAmt: g.overallDiscountAmt, gstRate: g.gstRate, taxable: g.taxable,
      cgst: g.cgst, sgst: g.sgst, igst: g.igst, total: g.total,
      isOptional: Boolean(items[i]?.isOptional),
    })),
    subtotal: gst.subtotal,
    discountTotal: gst.discountTotal,
    overallDiscountTotal: gst.overallDiscountTotal,
    overallDiscountLabel: watched.overallDiscountType === 'PERCENT'
      ? `Overall Discount (${num(watched.overallDiscountValue)}%)`
      : 'Overall Discount',
    taxableTotal: gst.taxableTotal,
    cgstTotal: gst.cgstTotal,
    sgstTotal: gst.sgstTotal,
    igstTotal: gst.igstTotal,
    charges: gst.charges,
    freight: gst.freight,
    roundOff: gst.roundOff,
    grandTotal: gst.grandTotal,
    notes: watched.notes ?? '',
    terms: watched.terms ?? '',
    paymentTerms: watched.paymentTerms ?? '',
    deliveryTimeline: watched.deliveryTimeline ?? '',
    warranty: watched.warranty ?? '',
    additionalInstructions: watched.additionalInstructions ?? '',
    language: watched.pdfLanguage ?? 'EN',
  };

  const submit = form.handleSubmit(
    (values) => save.mutate(values),
    () => toast.error('Check the form', 'Fix the highlighted fields before saving.'),
  );

  return (
    <div>
      <PageHeader
        title={editing ? `Edit ${existing?.number ?? 'quotation'}` : 'New Quotation'}
        description="Items, rates, discounts and GST mirror exactly what will be printed and emailed."
        actions={
          <>
            <Link to="/quotations"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <Button onClick={submit} disabled={save.isPending}><Save size={15} /> {save.isPending ? 'Saving…' : 'Save quotation'}</Button>
          </>
        }
      />

      <form onSubmit={submit} className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_560px]">
        {/* ── Left: editor ── */}
        <div className="min-w-0 space-y-4">
          <div className="card-surface p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-1">
                <Label>Customer *</Label>
                <div className="flex gap-1.5">
                  <Combobox
                    value={watched.customerId ?? ''}
                    onChange={(next) => form.setValue('customerId', next, { shouldDirty: true, shouldValidate: true })}
                    options={customerOptions}
                    placeholder="Select customer…"
                    searchPlaceholder="Search by name, mobile or GSTIN…"
                    emptyText="No client matches. Add a new customer below."
                    ariaLabel="Customer"
                  />
                  <Button type="button" size="icon" variant="outline" aria-label="Add new customer" title="Add new customer" onClick={() => setClientOpen(true)}>
                    <UserPlus size={15} />
                  </Button>
                </div>
                <FieldError message={err.customerId?.message} />
              </div>
              <div>
                <Label>Date *</Label>
                <Input type="date" {...form.register('date')} />
                <FieldError message={err.date?.message} />
              </div>
              <div>
                <Label>Valid Until</Label>
                <Input type="date" {...form.register('validUntil')} />
              </div>
              <div className="sm:col-span-3">
                <Label>Subject / Title</Label>
                <Input placeholder="e.g. Supply of office furniture — Phase 1" {...form.register('subject')} />
              </div>
              <div>
                <Label>Project Name</Label>
                <Input placeholder="Optional" {...form.register('projectName')} />
              </div>
              <div>
                <Label>Reference Number</Label>
                <Input placeholder="Optional" {...form.register('referenceNumber')} />
              </div>
              <div className="flex items-end gap-4 pb-1 text-xs text-slate-500">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" {...form.register('pricesIncludeTax')} /> Prices include GST
                </label>
              </div>
              <div className="sm:col-span-3">
                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                  {taxType === 'INTRA_STATE' ? 'CGST + SGST (intra-state)' : taxType === 'INTER_STATE' ? 'IGST (inter-state)' : 'No GST'}
                </span>
              </div>
            </div>
          </div>

          <DocumentItemsPanel control={form.control} errors={err} products={products?.items} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="card-surface p-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Charges</h3>
                <Button
                  type="button" size="sm" variant="outline"
                  onClick={() => chargesArray.append({ name: '', amount: 0, isTaxable: false, gstRate: 0 })}
                >
                  <Plus size={13} /> Add charge
                </Button>
              </div>
              {chargesArray.fields.length === 0 && (
                <p className="mb-2 text-[11px] text-slate-400">Shipping, packing, installation or any other charge. Taxable charges can carry GST.</p>
              )}
              <div className="space-y-2">
                {chargesArray.fields.map((field, i) => (
                  <div key={field.id} className="grid grid-cols-[minmax(0,1fr)_5rem_5rem_auto] items-center gap-1.5">
                    <Input placeholder="Charge name" {...form.register(`charges.${i}.name`)} />
                    <Input type="number" min="0" step="0.01" placeholder="Amount" {...form.register(`charges.${i}.amount`)} />
                    <Input type="number" min="0" max="100" step="0.01" placeholder="GST %" {...form.register(`charges.${i}.gstRate`)} />
                    <Button type="button" size="icon" variant="ghost" aria-label="Remove charge" onClick={() => chargesArray.remove(i)}>
                      <Trash2 size={14} className="text-red-500" />
                    </Button>
                    <label className="col-span-4 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <input type="checkbox" className="h-3 w-3 accent-blue-600" {...form.register(`charges.${i}.isTaxable`)} /> Taxable at the GST rate above
                    </label>
                  </div>
                ))}
              </div>

              <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 dark:border-slate-700 sm:grid-cols-2">
                <div>
                  <Label>Overall Discount</Label>
                  <Select {...form.register('overallDiscountType')}>
                    <option value="NONE">None</option>
                    <option value="PERCENT">Percentage (%)</option>
                    <option value="AMOUNT">Fixed amount (₹)</option>
                  </Select>
                </div>
                <div>
                  <Label>Discount Value</Label>
                  <Input
                    type="number" min="0" step="0.01"
                    disabled={(watched.overallDiscountType ?? 'NONE') === 'NONE'}
                    {...form.register('overallDiscountValue')}
                  />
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
                  {Number(gst.discountTotal) > 0 && (<><span>Line Discount</span><span className="text-right text-red-600">- {formatMoney(gst.discountTotal)}</span></>)}
                  {Number(gst.overallDiscountTotal) > 0 && (<><span>Overall Discount</span><span className="text-right text-red-600">- {formatMoney(gst.overallDiscountTotal)}</span></>)}
                  <span>Taxable</span><span className="text-right font-medium text-slate-700 dark:text-slate-200">{formatMoney(gst.taxableTotal)}</span>
                  {taxType === 'INTRA_STATE' ? (<>
                    <span>CGST</span><span className="text-right">{formatMoney(gst.cgstTotal)}</span>
                    <span>SGST</span><span className="text-right">{formatMoney(gst.sgstTotal)}</span>
                  </>) : taxType === 'INTER_STATE' ? (
                    <><span>IGST</span><span className="text-right">{formatMoney(gst.igstTotal)}</span></>
                  ) : null}
                  {Number(gst.chargesTotal) > 0 && (<><span>Charges</span><span className="text-right">{formatMoney(gst.chargesTotal)}</span></>)}
                  <span className="pt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-50">Grand Total</span>
                  <span className="pt-1.5 text-right text-sm font-semibold text-blue-700 dark:text-blue-300">{formatMoney(gst.grandTotal)}</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 card-surface p-4">
              <div>
                <Label>Notes (printed on the document)</Label>
                <Textarea rows={2} {...form.register('notes')} />
              </div>
              <div>
                <Label>Terms &amp; Conditions</Label>
                <Textarea rows={3} placeholder="Leave blank to use your company defaults" {...form.register('terms')} />
              </div>
              <div>
                <Label>Payment Terms</Label>
                <Textarea rows={2} placeholder="e.g. 50% advance, balance on delivery" {...form.register('paymentTerms')} />
              </div>
              <div>
                <Label>Delivery Timeline</Label>
                <Input placeholder="e.g. 7–10 working days" {...form.register('deliveryTimeline')} />
              </div>
              <div>
                <Label>Warranty</Label>
                <Input placeholder="e.g. 12 months against manufacturing defects" {...form.register('warranty')} />
              </div>
              <div>
                <Label>Additional Instructions</Label>
                <Textarea rows={2} {...form.register('additionalInstructions')} />
              </div>
            </div>
          </div>

          <div className="card-surface p-4">
            <h3 className="mb-3 text-sm font-semibold">PDF settings</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>PDF language</Label>
                <Select {...form.register('pdfLanguage')}>
                  <option value="EN">English</option>
                  <option value="HI">हिन्दी (Hindi)</option>
                </Select>
              </div>
              <div>
                <Label>Template</Label>
                <Select {...form.register('template')}>
                  <option value="classic">Classic</option>
                  <option value="modern">Modern</option>
                  <option value="minimal">Minimal</option>
                  {(templates ?? []).filter((t) => t.isActive).map((t) => (
                    <option key={t.id} value={t.id}>{t.name} (custom)</option>
                  ))}
                </Select>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">These override the company defaults for this quotation only.</p>
          </div>
        </div>

        {/* ── Right: live preview ── */}
        <div className="xl:sticky xl:top-4 xl:self-start">
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Live preview</div>
          <DocumentPreview doc={previewDoc} company={company ?? {}} />
        </div>
      </form>

      <Dialog open={clientOpen} onOpenChange={setClientOpen}>
        <DialogContent title="Add new customer" description="Saved immediately and selected on this quotation." className="max-w-lg">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Customer Name *</Label>
              <Input value={clientForm.name} onChange={(e) => setClientForm((f) => ({ ...f, name: e.target.value }))} placeholder="Rajesh Kumar" />
            </div>
            <div>
              <Label>Mobile *</Label>
              <Input value={clientForm.mobile} onChange={(e) => setClientForm((f) => ({ ...f, mobile: e.target.value }))} />
            </div>
            <div>
              <Label>Email *</Label>
              <Input type="email" value={clientForm.email} onChange={(e) => setClientForm((f) => ({ ...f, email: e.target.value }))} />
            </div>
            <p className="text-[11px] text-slate-500 sm:col-span-2">Provide at least one contact method — mobile or email.</p>
            <div>
              <Label>Contact Person</Label>
              <Input value={clientForm.contactPerson} onChange={(e) => setClientForm((f) => ({ ...f, contactPerson: e.target.value }))} />
            </div>
            <div>
              <Label>GSTIN</Label>
              <Input className="uppercase" value={clientForm.gstin} onChange={(e) => setClientForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() }))} placeholder="27ABCDE1234F1Z5" />
            </div>
            <div>
              <Label>State</Label>
              <Input value={clientForm.state} onChange={(e) => setClientForm((f) => ({ ...f, state: e.target.value }))} />
            </div>
            <div>
              <Label>State Code</Label>
              <Input maxLength={2} className="uppercase" value={clientForm.stateCode} onChange={(e) => setClientForm((f) => ({ ...f, stateCode: e.target.value }))} placeholder="27" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClientOpen(false)}>Cancel</Button>
            <Button
              disabled={!clientForm.name.trim() || (!clientForm.mobile.trim() && !clientForm.email.trim()) || createClient.isPending}
              onClick={() => createClient.mutate()}
            >
              {createClient.isPending ? 'Adding…' : 'Add customer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
