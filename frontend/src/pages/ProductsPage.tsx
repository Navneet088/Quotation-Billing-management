import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Package, Plus, Pencil, Trash2, Search, Copy, Upload, Boxes, Eye, EyeOff } from 'lucide-react';
import { api, ApiError, ApiList } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Label, FieldError } from '@/components/ui/input';
import { EmptyState, Badge } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/common';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Table, THead, TBody, TR, TH, TD, TableSkeleton } from '@/components/ui/table';
import { formatMoney, formatNumber } from '@/lib/utils';
import { toast } from '@/store/toasts';
import { API_URL } from '@/services/api';

const GST_RATES = [0, 5, 12, 18, 28];
const UNITS = ['NOS', 'PCS', 'KG', 'G', 'LTR', 'MTR', 'FT', 'SQF', 'BOX', 'SET', 'BAG', 'BTL', 'DOZ', 'ROL', 'MTS', 'HRS', 'DAY', 'JOB'];

export interface Product {
  id: string;
  name: string;
  sku?: string | null;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
  unit: string;
  hsnSac?: string | null;
  gstRate: number;
  purchasePrice: number;
  sellingPrice: number;
  description?: string | null;
  imagePath?: string | null;
  isService: boolean;
  isActive?: boolean;
}

const productSchema = z.object({
  name: z.string().min(1, 'Product name is required'),
  sku: z.string().optional(),
  categoryName: z.string().optional(),
  unit: z.string().min(1),
  hsnSac: z.string().optional(),
  gstRate: z.coerce.number().min(0).max(100),
  purchasePrice: z.coerce.number().min(0),
  sellingPrice: z.coerce.number().min(0),
  description: z.string().optional(),
  isService: z.coerce.boolean().default(false),
  isActive: z.coerce.boolean().default(true),
});

type ProductForm = z.infer<typeof productSchema>;

const emptyForm: ProductForm = {
  name: '', sku: '', categoryName: '', unit: 'NOS', hsnSac: '', gstRate: 18,
  purchasePrice: 0, sellingPrice: 0, description: '', isService: false, isActive: true,
};

export default function ProductsPage() {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState('');
  const [dialogOpen, setDialogOpen] = useState(Boolean(params.get('new')));
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);

  const query = new URLSearchParams({ limit: '50', sort: 'name', order: 'asc', ...(search ? { q: search } : {}), ...(category ? { category } : {}), ...(type ? { type } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ['products', query.toString()],
    queryFn: () => api.get<ApiList<Product>>(`/products?${query.toString()}`),
  });
  const { data: cats } = useQuery({
    queryKey: ['product-categories'],
    queryFn: () => api.get<{ id: string; name: string; _count: { products: number } }[]>('/products/categories'),
  });

  const form = useForm<ProductForm>({ resolver: zodResolver(productSchema), defaultValues: emptyForm });

  const openNew = () => { setEditing(null); form.reset(emptyForm); setDialogOpen(true); };
  const openEdit = (p: Product) => {
    setEditing(p);
    form.reset({
      name: p.name, sku: p.sku ?? '', categoryName: p.category?.name ?? '', unit: p.unit, hsnSac: p.hsnSac ?? '',
      gstRate: Number(p.gstRate), purchasePrice: Number(p.purchasePrice), sellingPrice: Number(p.sellingPrice),
      description: p.description ?? '', isService: p.isService, isActive: p.isActive !== false,
    });
    setDialogOpen(true);
  };

  const save = useMutation({
    mutationFn: (values: ProductForm) => (editing ? api.put(`/products/${editing.id}`, values) : api.post('/products', values)),
    onSuccess: () => {
      toast.success(editing ? 'Product updated' : 'Product added');
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['product-categories'] });
    },
    onError: (e) => toast.error('Could not save product', (e as ApiError).message),
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api.patch(`/products/${id}/status`, { isActive }),
    onSuccess: (_d, v) => {
      toast.success(v.isActive ? 'Product activated' : 'Product deactivated');
      qc.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (e) => toast.error('Could not update status', (e as ApiError).message),
  });

  const duplicate = useMutation({
    mutationFn: (id: string) => api.post(`/products/${id}/duplicate`),
    onSuccess: () => {
      toast.success('Product duplicated', 'The copy has no SKU — set one before use.');
      qc.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (e) => toast.error('Duplicate failed', (e as ApiError).message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ archived?: boolean; deleted?: boolean }>(`/products/${id}`),
    onSuccess: (r) => {
      toast.success(r.archived ? 'Product archived (used in documents)' : 'Product deleted');
      setDeleting(null);
      qc.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (e) => { toast.error('Delete failed', (e as ApiError).message); setDeleting(null); },
  });

  const uploadImage = useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => {
      const fd = new FormData();
      fd.append('image', file);
      return api.postForm(`/products/${id}/image`, fd);
    },
    onSuccess: () => {
      toast.success('Image uploaded');
      qc.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (e) => toast.error('Upload failed', (e as ApiError).message),
  });

  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Products & Services"
        description="Catalogue used by every document — prices, GST and HSN/SAC auto-fill when items are picked."
        actions={<Button onClick={openNew}><Plus size={15} /> Add product</Button>}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-8" placeholder="Search name, SKU, HSN…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select className="max-w-44" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {cats?.map((c) => <option key={c.id} value={c.name}>{c.name} ({c._count.products})</option>)}
        </Select>
        <Select className="max-w-36" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          <option value="PRODUCT">Products</option>
          <option value="SERVICE">Services</option>
        </Select>
      </div>

      <div className="overflow-hidden card-surface">
        {isLoading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Package}
            title={search || category ? 'No products match your filters' : 'No products yet'}
            description={search || category ? 'Adjust the search or category filter.' : 'Add products so quotations and invoices can pull prices, GST and HSN automatically.'}
            action={!search && !category && <Button onClick={openNew}><Plus size={15} /> Add product</Button>}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Item</TH><TH>HSN/SAC</TH><TH>Unit</TH><TH className="text-right">GST</TH>
                <TH className="text-right">Purchase</TH><TH className="text-right">Selling</TH><TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((p) => (
                <TR key={p.id}>
                  <TD>
                    <div className="flex items-center gap-2">
                      {p.imagePath ? (
                        <img src={api.downloadUrl(`/uploads/${p.imagePath}`)} alt="" className="h-8 w-8 rounded object-cover" />
                      ) : (
                        <span className="flex h-8 w-8 items-center justify-center rounded bg-slate-100 text-slate-400 dark:bg-slate-700"><Boxes size={14} /></span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800 dark:text-slate-100">{p.name}</p>
                        <div className="flex gap-1 text-[11px] text-slate-400">
                          {p.sku && <span>{p.sku}</span>}
                          {p.category?.name && <span>· {p.category.name}</span>}
                          {p.isService && <Badge variant="info">service</Badge>}
                          {p.isActive === false && <Badge variant="warning">inactive</Badge>}
                        </div>
                      </div>
                    </div>
                  </TD>
                  <TD className="text-xs">{p.hsnSac ?? '—'}</TD>
                  <TD className="text-xs">{p.unit}</TD>
                  <TD className="text-right text-xs">{Number(p.gstRate)}%</TD>
                  <TD className="text-right text-xs text-slate-500">{formatMoney(p.purchasePrice)}</TD>
                  <TD className="text-right font-medium">{formatMoney(p.sellingPrice)}</TD>
                  <TD className="text-right">
                    <div className="flex justify-end gap-0.5">
                      <label className="cursor-pointer rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label={`Upload image for ${p.name}`}>
                        <Upload size={14} />
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                          onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadImage.mutate({ id: p.id, file: f }); e.target.value = ''; }} />
                      </label>
                      <Button size="icon" variant="ghost" aria-label={`Duplicate ${p.name}`} onClick={() => duplicate.mutate(p.id)}><Copy size={14} /></Button>
                      <Button
                        size="icon" variant="ghost"
                        aria-label={p.isActive === false ? `Activate ${p.name}` : `Deactivate ${p.name}`}
                        onClick={() => toggleActive.mutate({ id: p.id, isActive: p.isActive === false })}
                      >
                        {p.isActive === false ? <Eye size={14} className="text-emerald-500" /> : <EyeOff size={14} className="text-slate-400" />}
                      </Button>
                      <Button size="icon" variant="ghost" aria-label={`Edit ${p.name}`} onClick={() => openEdit(p)}><Pencil size={14} /></Button>
                      <Button size="icon" variant="ghost" aria-label={`Delete ${p.name}`} onClick={() => setDeleting(p)}><Trash2 size={14} className="text-red-500" /></Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        {data && (
          <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-slate-700">
            {formatNumber(data.total, 0)} items
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title={editing ? `Edit ${editing.name}` : 'Add product'} className="max-w-xl" description="Prices are exclusive of GST by default.">
          <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Product Name *</Label>
              <Input {...form.register('name')} />
              <FieldError message={form.formState.errors.name?.message} />
            </div>
            <div><Label>SKU / Code</Label><Input {...form.register('sku')} /></div>
            <div>
              <Label>Category</Label>
              <Input {...form.register('categoryName')} list="category-options" placeholder="e.g. Fasteners" />
              <datalist id="category-options">
                {cats?.map((c) => <option key={c.id} value={c.name} />)}
              </datalist>
            </div>
            <div>
              <Label>Unit</Label>
              <Select {...form.register('unit')}>
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </Select>
            </div>
            <div><Label>HSN / SAC Code</Label><Input {...form.register('hsnSac')} /></div>
            <div>
              <Label>GST Rate %</Label>
              <Select {...form.register('gstRate')}>
                {[...GST_RATES, 3].sort((a, b) => a - b).map((r) => <option key={r} value={r}>{r}%</option>)}
                <option value="0.25">0.25%</option>
                <option value="3">3%</option>
              </Select>
            </div>
            <div>
              <Label>Purchase Price (₹)</Label>
              <Input type="number" step="0.01" {...form.register('purchasePrice')} />
            </div>
            <div>
              <Label>Selling Price (₹)</Label>
              <Input type="number" step="0.01" {...form.register('sellingPrice')} />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600 sm:col-span-2 dark:text-slate-300">
              <input type="checkbox" {...form.register('isService')} className="h-4 w-4 rounded" />
              This is a service (not a physical product)
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-600 sm:col-span-2 dark:text-slate-300">
              <input type="checkbox" {...form.register('isActive')} className="h-4 w-4 rounded" />
              Active — available when picking items on quotations
            </label>
            <div className="sm:col-span-2"><Label>Description</Label><Textarea {...form.register('description')} rows={2} /></div>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Add product'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        message="Products used in documents are archived instead of deleted so historical documents keep their item snapshots."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
