import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save, ArrowLeft, Trash2, Plus, Truck, Info } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, Select, Textarea, Label, FieldError } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/common';
import { Table, THead, TBody, TR, TH, TD } from '@/components/ui/table';
import { formatMoney } from '@/lib/utils';
import { num, type Customer, type DeliveryNote, type Invoice } from '@/types/documents';
import { toast } from '@/store/toasts';

const itemSchema = z.object({
  productId: z.string().nullish(),
  name: z.string().min(1, 'Required'),
  hsnSac: z.string().optional(),
  unit: z.string().default('NOS'),
  quantity: z.coerce.number().positive('Qty > 0'),
});

const dnFormSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  date: z.string().min(1, 'Date is required'),
  transportDetails: z.string().optional(),
  vehicleNumber: z.string().optional(),
  receiverName: z.string().optional(),
  remarks: z.string().optional(),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
});

type DnForm = z.infer<typeof dnFormSchema>;

type DnItem = DnForm['items'][number];

function emptyForm(): DnForm {
  return {
    customerId: '',
    date: new Date().toISOString().slice(0, 10),
    transportDetails: '',
    vehicleNumber: '',
    receiverName: '',
    remarks: '',
    items: [{ productId: null, name: '', hsnSac: '', unit: 'NOS', quantity: 1 }],
  };
}

export default function DeliveryNoteEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const editing = Boolean(id);
  const [searchParams] = useSearchParams();
  const fromInvoiceId = searchParams.get('invoice');

  const { data: customers } = useQuery({
    queryKey: ['customers', 'all'],
    queryFn: () => api.get<{ items: Customer[] }>('/customers?limit=100&sort=name&order=asc'),
  });
  const { data: existing } = useQuery({
    queryKey: ['delivery-note', id],
    queryFn: () => api.get<DeliveryNote>(`/delivery-notes/${id}`),
    enabled: editing,
  });
  const { data: sourceInvoice } = useQuery({
    queryKey: ['invoice', fromInvoiceId],
    queryFn: () => api.get<Invoice>(`/invoices/${fromInvoiceId}`),
    enabled: Boolean(fromInvoiceId) && !editing,
  });

  const form = useForm<DnForm>({ resolver: zodResolver(dnFormSchema), defaultValues: emptyForm() });

  // Load existing values exactly once per delivery note (refetches never wipe edits).
  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (editing && existing && loadedRef.current !== existing.id) {
      loadedRef.current = existing.id;
      form.reset({
        customerId: existing.customerId,
        date: existing.date.slice(0, 10),
        transportDetails: existing.transportDetails ?? '',
        vehicleNumber: existing.vehicleNumber ?? '',
        receiverName: existing.receiverName ?? '',
        remarks: existing.remarks ?? '',
        items: existing.items.map((it) => ({
          productId: it.productId ?? null,
          name: it.name,
          hsnSac: it.hsnSac ?? '',
          unit: it.unit ?? 'NOS',
          quantity: num(it.quantity),
        })),
      });
    }
  }, [editing, existing, form]);

  // Prefill from a source invoice (clone flow) exactly once.
  const invoiceLoadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!editing && sourceInvoice && invoiceLoadedRef.current !== sourceInvoice.id) {
      invoiceLoadedRef.current = sourceInvoice.id;
      form.reset({
        customerId: sourceInvoice.customerId,
        date: new Date().toISOString().slice(0, 10),
        transportDetails: sourceInvoice.transportDetails ?? '',
        vehicleNumber: sourceInvoice.vehicleNumber ?? '',
        receiverName: '',
        remarks: '',
        items: sourceInvoice.items.map((it) => ({
          productId: it.productId ?? null,
          name: it.name,
          hsnSac: it.hsnSac ?? '',
          unit: it.unit ?? 'NOS',
          quantity: num(it.quantity),
        })),
      });
    }
  }, [editing, sourceInvoice, form]);

  const save = useMutation({
    mutationFn: (values: DnForm) => {
      const payload = {
        customerId: values.customerId,
        date: values.date,
        transportDetails: values.transportDetails || null,
        vehicleNumber: values.vehicleNumber || null,
        receiverName: values.receiverName || null,
        remarks: values.remarks || null,
        items: values.items.map((it) => ({ ...it, productId: it.productId || null })),
      };
      if (editing) return api.put<DeliveryNote>(`/delivery-notes/${id}`, payload);
      const qs = fromInvoiceId ? `?fromInvoiceId=${fromInvoiceId}` : '';
      return api.post<DeliveryNote>(`/delivery-notes${qs}`, payload);
    },
    onSuccess: (saved) => {
      toast.success(`${saved.number} saved`);
      qc.invalidateQueries({ queryKey: ['delivery-notes'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/delivery-notes/${saved.id}`);
    },
    onError: (e) => toast.error('Could not save delivery note', (e as ApiError).message),
  });

  const err = form.formState.errors;
  const items = form.watch('items') ?? [];
  const customerId = form.watch('customerId');
  const selectedCustomer = customers?.items.find((c) => c.id === customerId);

  const addItem = () => {
    const current = form.getValues('items');
    form.setValue('items', [...current, { productId: null, name: '', hsnSac: '', unit: 'NOS', quantity: 1 }], { shouldValidate: false });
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
        title={editing ? `Edit ${existing?.number ?? 'delivery note'}` : fromInvoiceId ? 'New Delivery Note (from invoice)' : 'New Delivery Note'}
        description="Quantities only — nothing about prices is shown on a delivery note."
        actions={
          <>
            <Link to="/delivery-notes"><Button variant="outline"><ArrowLeft size={14} /> Back</Button></Link>
            <Button onClick={submit} disabled={save.isPending}><Save size={15} /> {save.isPending ? 'Saving…' : 'Save delivery note'}</Button>
          </>
        }
      />

      {fromInvoiceId && sourceInvoice && !editing && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-200">
          <Info size={15} />
          Cloning from invoice {sourceInvoice.number} ({formatMoney(num(sourceInvoice.grandTotal))}) — customer and line items are pre-filled; transport details are inherited.
          <Link to={`/delivery-notes/new`} className={buttonVariants({ variant: 'ghost', size: 'sm' }) + ' ml-auto'}>Start blank instead</Link>
        </div>
      )}

      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Customer *</Label>
              <Select {...form.register('customerId')}>
                <option value="">— Select customer —</option>
                {customers?.items.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
              <FieldError message={err.customerId?.message} />
              {selectedCustomer && (
                <p className="mt-1 text-[11px] text-slate-400">{[selectedCustomer.billingAddress, selectedCustomer.state].filter(Boolean).join(', ')}</p>
              )}
            </div>
            <div>
              <Label>Delivery Date *</Label>
              <Input type="date" {...form.register('date')} />
              <FieldError message={err.date?.message} />
            </div>
            <div>
              <Label>Received By</Label>
              <Input placeholder="Name of the person receiving goods" {...form.register('receiverName')} />
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-700">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Items</h2>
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
                <TH className="w-32">HSN/SAC</TH>
                <TH className="w-28">Unit</TH>
                <TH className="w-28 text-right">Quantity *</TH>
                <TH className="w-10"></TH>
              </TR>
            </THead>
            <TBody>
              {items.map((it, i) => (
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
                  <TD>
                    <Button type="button" size="icon" variant="ghost" disabled={items.length <= 1} onClick={() => removeItem(i)} aria-label={`Remove item ${i + 1}`}>
                      <Trash2 size={14} className="text-red-500" />
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div className="grid grid-cols-[auto_1fr] gap-2">
              <Truck size={14} className="mt-2 text-slate-400" />
              <div className="space-y-2">
                <Input placeholder="Transport details (transporter, LR no…)" {...form.register('transportDetails')} />
                <Input placeholder="Vehicle number" {...form.register('vehicleNumber')} />
              </div>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <Label>Remarks (printed on the document)</Label>
            <Textarea rows={2} {...form.register('remarks')} />
          </div>
        </div>
      </form>
    </div>
  );
}
