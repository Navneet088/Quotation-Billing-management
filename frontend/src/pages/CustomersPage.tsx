import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Users, Plus, Pencil, Trash2, Phone, Mail, Search, ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { api, ApiError, ApiList } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Label, FieldError } from '@/components/ui/input';
import { EmptyState, Skeleton } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/common';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Table, THead, TBody, TR, TH, TD, TableSkeleton } from '@/components/ui/table';
import { formatMoney, formatNumber } from '@/lib/utils';
import { toast } from '@/store/toasts';

export interface Customer {
  id: string;
  name: string;
  contactPerson?: string | null;
  mobile?: string | null;
  alternateMobile?: string | null;
  email?: string | null;
  gstin?: string | null;
  gstRegistered?: 'YES' | 'NO' | 'UNKNOWN';
  customerType?: string;
  billingAddress?: string | null;
  shippingAddress?: string | null;
  country?: string | null;
  state?: string | null;
  stateCode?: string | null;
  city?: string | null;
  pincode?: string | null;
  notes?: string | null;
  openingBalance?: number;
  outstanding?: number;
  invoiceCount?: number;
  quotationCount?: number;
}

const customerSchema = z.object({
  name: z.string().min(1, 'Customer name is required'),
  contactPerson: z.string().optional(),
  mobile: z.string().optional(),
  alternateMobile: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  gstRegistered: z.enum(['YES', 'NO', 'UNKNOWN']).default('UNKNOWN'),
  gstin: z.string().trim().toUpperCase().regex(/^$|^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/, 'Invalid GSTIN (e.g. 27ABCDE1234F1Z5)').optional(),
  customerType: z.enum(['B2B', 'B2C', 'EXPORT', 'OTHER']).default('B2C'),
  billingAddress: z.string().optional(),
  shippingAddress: z.string().optional(),
  country: z.string().optional(),
  state: z.string().optional(),
  stateCode: z.string().optional(),
  city: z.string().optional(),
  pincode: z.string().optional(),
  notes: z.string().optional(),
  openingBalance: z.coerce.number().min(0).default(0),
}).superRefine((v, ctx) => {
  if (!v.mobile?.trim() && !v.email?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['mobile'], message: 'Provide a mobile number or email' });
  }
  if (v.gstRegistered === 'YES' && !v.gstin?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['gstin'], message: 'GSTIN is required for a GST-registered customer' });
  }
});

type CustomerForm = z.infer<typeof customerSchema>;

const emptyForm: CustomerForm = {
  name: '', contactPerson: '', mobile: '', alternateMobile: '', email: '', gstRegistered: 'UNKNOWN', gstin: '',
  customerType: 'B2C', billingAddress: '', shippingAddress: '', country: 'India', state: '', stateCode: '',
  city: '', pincode: '', notes: '', openingBalance: 0,
};

export default function CustomersPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const page = Number(params.get('page') ?? '1');
  const [dialogOpen, setDialogOpen] = useState(Boolean(params.get('new')));
  const [editing, setEditing] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState<Customer | null>(null);

  const query = new URLSearchParams({ page: String(page), limit: '10', sort: 'name', order: 'asc', ...(search ? { q: search } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ['customers', query.toString()],
    queryFn: () => api.get<ApiList<Customer>>(`/customers?${query.toString()}`),
  });

  const form = useForm<CustomerForm>({ resolver: zodResolver(customerSchema), defaultValues: emptyForm });

  const openNew = () => {
    setEditing(null);
    form.reset(emptyForm);
    setDialogOpen(true);
  };
  const openEdit = (c: Customer) => {
    setEditing(c);
    form.reset({
      name: c.name, contactPerson: c.contactPerson ?? '', mobile: c.mobile ?? '', alternateMobile: c.alternateMobile ?? '',
      email: c.email ?? '', gstRegistered: c.gstRegistered ?? 'UNKNOWN', gstin: c.gstin ?? '',
      customerType: (c.customerType as CustomerForm['customerType']) ?? 'B2C',
      billingAddress: c.billingAddress ?? '', shippingAddress: c.shippingAddress ?? '', country: c.country ?? 'India',
      state: c.state ?? '', stateCode: c.stateCode ?? '', city: c.city ?? '', pincode: c.pincode ?? '',
      notes: c.notes ?? '', openingBalance: c.openingBalance ?? 0,
    });
    setDialogOpen(true);
  };

  const save = useMutation({
    mutationFn: (values: CustomerForm) =>
      editing ? api.put(`/customers/${editing.id}`, values) : api.post('/customers', values),
    onSuccess: () => {
      toast.success(editing ? 'Customer updated' : 'Customer added');
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (e) => toast.error('Could not save customer', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ archived?: boolean; deleted?: boolean }>(`/customers/${id}`),
    onSuccess: (r) => {
      toast.success(r.archived ? 'Customer archived (has documents)' : 'Customer deleted');
      setDeleting(null);
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (e) => {
      toast.error('Delete failed', (e as ApiError).message);
      setDeleting(null);
    },
  });

  const totalPages = data?.pages ?? 1;

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Add customers once, then select them on any quotation, invoice or receipt."
        actions={<Button onClick={openNew}><Plus size={15} /> Add customer</Button>}
      />

      <div className="mb-3 flex items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-8"
            placeholder="Search name, mobile, GSTIN, city…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setParams({ q: e.target.value });
            }}
          />
        </div>
      </div>

      <div className="overflow-hidden card-surface">
        {isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={Users}
            title={search ? 'No customers match your search' : 'No customers yet'}
            description={search ? 'Try a different search term.' : 'Add your first customer to start creating quotations and invoices.'}
            action={!search && <Button onClick={openNew}><Plus size={15} /> Add customer</Button>}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Contact</TH>
                <TH>Location</TH>
                <TH className="text-right">Outstanding</TH>
                <TH>Docs</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {data.items.map((c) => (
                <TR key={c.id}>
                  <TD>
                    <Link to={`/customers/${c.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{c.name}</Link>
                    <div className="flex gap-1.5 text-[11px] text-slate-400">
                      {c.customerType && <span className="rounded bg-slate-100 px-1 dark:bg-slate-700">{c.customerType}</span>}
                      {c.gstin && <span>{c.gstin}</span>}
                    </div>
                  </TD>
                  <TD>
                    <div className="flex items-center gap-1 text-xs"><Phone size={11} /> {c.mobile ?? '—'}</div>
                    {c.email && <div className="flex items-center gap-1 text-xs text-slate-400"><Mail size={11} /> {c.email}</div>}
                  </TD>
                  <TD className="text-xs">
                    <div className="flex items-center gap-1"><MapPin size={11} /> {[c.city, c.state].filter(Boolean).join(', ') || '—'}</div>
                  </TD>
                  <TD className={`text-right font-medium ${(c.outstanding ?? 0) > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                    {formatMoney(c.outstanding ?? 0)}
                  </TD>
                  <TD className="text-xs text-slate-500">{c.invoiceCount ?? 0} inv · {c.quotationCount ?? 0} qt</TD>
                  <TD className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="icon" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => openEdit(c)}><Pencil size={14} /></Button>
                      <Button size="icon" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)}><Trash2 size={14} className="text-red-500" /></Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-slate-700">
            <span>{formatNumber(data.total, 0)} customers · page {data.page} of {data.pages}</span>
            <div className="flex gap-1">
              <Button size="icon" variant="outline" disabled={page <= 1}
                onClick={() => setParams((p) => { p.set('page', String(page - 1)); return p; })}>
                <ChevronLeft size={14} />
              </Button>
              <Button size="icon" variant="outline" disabled={page >= totalPages}
                onClick={() => setParams((p) => { p.set('page', String(page + 1)); return p; })}>
                <ChevronRight size={14} />
              </Button>
            </div>
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title={editing ? `Edit ${editing.name}` : 'Add customer'} className="max-w-2xl" description="Fields marked * are required.">
          <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Customer Name *</Label>
              <Input {...form.register('name')} placeholder="Rajesh Kumar" />
              <FieldError message={form.formState.errors.name?.message} />
            </div>
            <div><Label>Contact Person</Label><Input {...form.register('contactPerson')} /></div>
            <div>
              <Label>Customer Type</Label>
              <Select {...form.register('customerType')}>
                <option value="B2C">B2C (retail)</option>
                <option value="B2B">B2B (registered)</option>
                <option value="EXPORT">Export</option>
                <option value="OTHER">Other</option>
              </Select>
            </div>
            <div><Label>Mobile</Label><Input {...form.register('mobile')} /></div>
            <div><Label>Alternate Mobile</Label><Input {...form.register('alternateMobile')} /></div>
            <div>
              <Label>Email</Label>
              <Input {...form.register('email')} />
              <FieldError message={form.formState.errors.email?.message} />
            </div>
            <div>
              <Label>GST Status</Label>
              <Select {...form.register('gstRegistered')}>
                <option value="UNKNOWN">Not specified</option>
                <option value="YES">GST registered</option>
                <option value="NO">Not registered</option>
              </Select>
            </div>
            <div>
              <Label>GSTIN</Label>
              <Input {...form.register('gstin')} className="uppercase" placeholder="27ABCDE1234F1Z5" />
              <FieldError message={form.formState.errors.gstin?.message} />
            </div>
            <div>
              <Label>Country</Label>
              <Input {...form.register('country')} placeholder="India" />
            </div>
            <div>
              <Label>State</Label>
              <Input {...form.register('state')} />
            </div>
            <div>
              <Label>State Code</Label>
              <Input {...form.register('stateCode')} maxLength={2} className="uppercase" placeholder="27" />
            </div>
            <div><Label>City</Label><Input {...form.register('city')} /></div>
            <div><Label>PIN Code</Label><Input {...form.register('pincode')} maxLength={6} /></div>
            <div className="sm:col-span-2"><Label>Billing Address</Label><Textarea {...form.register('billingAddress')} rows={2} /></div>
            <div className="sm:col-span-2"><Label>Shipping Address</Label><Textarea {...form.register('shippingAddress')} rows={2} /></div>
            <div>
              <Label>Opening Balance (₹)</Label>
              <Input type="number" step="0.01" {...form.register('openingBalance')} />
            </div>
            <div className="sm:col-span-2"><Label>Notes</Label><Textarea {...form.register('notes')} rows={2} /></div>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Add customer'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        message="Customers with quotations, invoices or receipts are archived instead of deleted, so historical documents stay intact."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
