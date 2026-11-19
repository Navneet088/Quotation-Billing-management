import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Truck, Plus, Pencil, Trash2, Search, Phone, Mail } from 'lucide-react';
import { api, ApiError, ApiList } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input, Textarea, Label, FieldError } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/card';
import { PageHeader, StatCard } from '@/components/ui/common';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Table, THead, TBody, TR, TH, TD, TableSkeleton } from '@/components/ui/table';
import { formatMoney, formatNumber } from '@/lib/utils';
import { toast } from '@/store/toasts';

export interface Supplier {
  id: string;
  name: string;
  contactPerson?: string | null;
  mobile?: string | null;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
  state?: string | null;
  stateCode?: string | null;
  city?: string | null;
  pincode?: string | null;
  notes?: string | null;
  openingBalance?: number;
  purchaseOrderCount?: number;
  purchaseTotal?: number;
}

const supplierSchema = z.object({
  name: z.string().min(1, 'Supplier name is required'),
  contactPerson: z.string().optional(),
  mobile: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  gstin: z.string().regex(/^$|^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/, 'Invalid GSTIN').optional(),
  address: z.string().optional(),
  state: z.string().optional(),
  stateCode: z.string().optional(),
  city: z.string().optional(),
  pincode: z.string().optional(),
  notes: z.string().optional(),
  openingBalance: z.coerce.number().min(0).default(0),
});

type SupplierForm = z.infer<typeof supplierSchema>;

const emptyForm: SupplierForm = {
  name: '', contactPerson: '', mobile: '', email: '', gstin: '', address: '',
  state: '', stateCode: '', city: '', pincode: '', notes: '', openingBalance: 0,
};

export default function SuppliersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleting, setDeleting] = useState<Supplier | null>(null);

  const query = new URLSearchParams({ limit: '50', sort: 'name', order: 'asc', ...(search ? { q: search } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ['suppliers', query.toString()],
    queryFn: () => api.get<ApiList<Supplier>>(`/suppliers?${query.toString()}`),
  });

  const form = useForm<SupplierForm>({ resolver: zodResolver(supplierSchema), defaultValues: emptyForm });

  const openNew = () => { setEditing(null); form.reset(emptyForm); setDialogOpen(true); };
  const openEdit = (s: Supplier) => {
    setEditing(s);
    form.reset({
      name: s.name, contactPerson: s.contactPerson ?? '', mobile: s.mobile ?? '', email: s.email ?? '',
      gstin: s.gstin ?? '', address: s.address ?? '', state: s.state ?? '', stateCode: s.stateCode ?? '',
      city: s.city ?? '', pincode: s.pincode ?? '', notes: s.notes ?? '', openingBalance: s.openingBalance ?? 0,
    });
    setDialogOpen(true);
  };

  const save = useMutation({
    mutationFn: (values: SupplierForm) => (editing ? api.put(`/suppliers/${editing.id}`, values) : api.post('/suppliers', values)),
    onSuccess: () => {
      toast.success(editing ? 'Supplier updated' : 'Supplier added');
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (e) => toast.error('Could not save supplier', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ archived?: boolean; deleted?: boolean }>(`/suppliers/${id}`),
    onSuccess: (r) => {
      toast.success(r.archived ? 'Supplier archived (has documents)' : 'Supplier deleted');
      setDeleting(null);
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (e) => { toast.error('Delete failed', (e as ApiError).message); setDeleting(null); },
  });

  const items = data?.items ?? [];
  const totalPurchases = items.reduce((a, s) => a + (s.purchaseTotal ?? 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Suppliers"
        description="Vendors you raise purchase orders against."
        actions={<Button onClick={openNew}><Plus size={15} /> Add supplier</Button>}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard icon={Truck} label="Suppliers" value={formatNumber(data?.total ?? 0, 0)} tone="violet" />
        <StatCard icon={Truck} label="Purchase value (page)" value={formatMoney(totalPurchases)} tone="blue" />
        <StatCard icon={Truck} label="With open POs" value={items.filter((s) => (s.purchaseOrderCount ?? 0) > 0).length} tone="amber" />
      </div>

      <div className="relative max-w-xs">
        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <Input className="pl-8" placeholder="Search suppliers…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
        {isLoading ? (
          <TableSkeleton rows={4} cols={4} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Truck}
            title={search ? 'No suppliers match your search' : 'No suppliers yet'}
            description={search ? 'Try a different search term.' : 'Add suppliers to start raising purchase orders.'}
            action={!search && <Button onClick={openNew}><Plus size={15} /> Add supplier</Button>}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Name</TH><TH>Contact</TH><TH>Location</TH><TH className="text-right">POs</TH><TH className="text-right">Purchase total</TH><TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((s) => (
                <TR key={s.id}>
                  <TD>
                    <span className="font-medium text-slate-800 dark:text-slate-100">{s.name}</span>
                    {s.gstin && <div className="text-[11px] text-slate-400">{s.gstin}</div>}
                  </TD>
                  <TD className="text-xs">
                    <div className="flex items-center gap-1"><Phone size={11} /> {s.mobile ?? '—'}</div>
                    {s.email && <div className="flex items-center gap-1 text-slate-400"><Mail size={11} /> {s.email}</div>}
                  </TD>
                  <TD className="text-xs">{[s.city, s.state].filter(Boolean).join(', ') || '—'}</TD>
                  <TD className="text-right">{s.purchaseOrderCount ?? 0}</TD>
                  <TD className="text-right font-medium">{formatMoney(s.purchaseTotal ?? 0)}</TD>
                  <TD className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="icon" variant="ghost" aria-label={`Edit ${s.name}`} onClick={() => openEdit(s)}><Pencil size={14} /></Button>
                      <Button size="icon" variant="ghost" aria-label={`Delete ${s.name}`} onClick={() => setDeleting(s)}><Trash2 size={14} className="text-red-500" /></Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title={editing ? `Edit ${editing.name}` : 'Add supplier'} className="max-w-xl" description="Fields marked * are required.">
          <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Supplier Name *</Label>
              <Input {...form.register('name')} />
              <FieldError message={form.formState.errors.name?.message} />
            </div>
            <div><Label>Contact Person</Label><Input {...form.register('contactPerson')} /></div>
            <div><Label>Mobile</Label><Input {...form.register('mobile')} /></div>
            <div>
              <Label>Email</Label>
              <Input {...form.register('email')} />
              <FieldError message={form.formState.errors.email?.message} />
            </div>
            <div>
              <Label>GSTIN</Label>
              <Input {...form.register('gstin')} className="uppercase" />
              <FieldError message={form.formState.errors.gstin?.message} />
            </div>
            <div><Label>State</Label><Input {...form.register('state')} /></div>
            <div><Label>State Code</Label><Input {...form.register('stateCode')} maxLength={2} className="uppercase" /></div>
            <div><Label>City</Label><Input {...form.register('city')} /></div>
            <div><Label>PIN Code</Label><Input {...form.register('pincode')} maxLength={6} /></div>
            <div className="sm:col-span-2"><Label>Address</Label><Textarea {...form.register('address')} rows={2} /></div>
            <div>
              <Label>Opening Balance (₹)</Label>
              <Input type="number" step="0.01" {...form.register('openingBalance')} />
            </div>
            <div className="sm:col-span-2"><Label>Notes</Label><Textarea {...form.register('notes')} rows={2} /></div>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Add supplier'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        message="Suppliers with purchase orders or expenses are archived instead of deleted, keeping purchase history intact."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
