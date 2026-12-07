import { useFieldArray, useWatch, type Control, type FieldErrors, type FieldValues } from 'react-hook-form';
import { useState } from 'react';
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { Plus, GripVertical, Trash2, Package, AlertTriangle, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Combobox from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { num, type ProductLite } from '@/types/documents';

export interface DocumentItemFormValues {
  productId?: string | null;
  name: string;
  description?: string;
  hsnSac?: string;
  unit: string;
  quantity: number;
  rate: number;
  discountPct: number;
  discountAmt: number;
  gstRate: number;
  isOptional?: boolean;
  includeInTotal?: boolean;
}

/** Sortable wrapper for one item row (drag handle only, vertical axis). */
function SortableRow({ id, children }: { id: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined, transition }}
      className={`grid grid-cols-[auto_repeat(4,minmax(0,1fr))_repeat(3,5.5rem)_auto] items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/70 p-1.5 transition-colors hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900/40 dark:hover:border-slate-600 ${
        isDragging ? 'relative z-10 opacity-80 shadow-lg' : ''
      }`}
    >
      <button type="button" className="cursor-grab text-slate-300 hover:text-slate-500" {...attributes} {...listeners} aria-label="Drag to reorder">
        <GripVertical size={14} />
      </button>
      {children}
    </div>
  );
}

interface Props<TFieldValues extends FieldValues> {
  control: Control<TFieldValues>;
  errors: FieldErrors<TFieldValues>;
  products?: ProductLite[];
  defaultGstRate?: number;
}

/** Minimal structural type the panel needs from any document form. */
type ItemsForm = { items: DocumentItemFormValues[] };

/**
 * Item table shared by every document builder: drag-to-reorder rows,
 * catalogue picker and inline rate/discount/GST editing.
 */
export default function DocumentItemsPanel<TFieldValues extends FieldValues>({ control, errors, products = [], defaultGstRate = 18 }: Props<TFieldValues>) {
  // The panel only touches the `items` array, which every document form has.
  const typedControl = control as unknown as Control<ItemsForm>;
  const typedErrors = errors as unknown as FieldErrors<ItemsForm>;
  const [pickerError, setPickerError] = useState(false);
  const { fields, append, insert, remove, move } = useFieldArray({ control: typedControl, name: 'items' });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const addFromCatalogue = (productId: string) => {
    const p = products.find((x) => x.id === productId);
    if (!p) {
      setPickerError(true);
      return;
    }
    setPickerError(false);
    append({
      productId: p.id, name: p.name, description: p.description ?? '', hsnSac: p.hsnSac ?? '',
      unit: p.unit, quantity: 1, rate: num(p.sellingPrice), discountPct: 0, discountAmt: 0, gstRate: num(p.gstRate),
      isOptional: false, includeInTotal: false,
    });
  };

  const duplicateRow = (index: number) => {
    const row = fields[index];
    if (!row) return;
    insert(index + 1, {
      productId: row.productId ?? null,
      name: row.name,
      description: row.description ?? '',
      hsnSac: row.hsnSac ?? '',
      unit: row.unit,
      quantity: row.quantity,
      rate: row.rate,
      discountPct: row.discountPct,
      discountAmt: row.discountAmt,
      gstRate: row.gstRate,
      isOptional: row.isOptional ?? false,
      includeInTotal: row.includeInTotal !== false,
    });
  };

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = fields.findIndex((f) => f.id === active.id);
    const to = fields.findIndex((f) => f.id === over.id);
    if (from < 0 || to < 0) return;
    move(from, to);
  };

  return (
    <div className="card-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-700">
        <span className="text-sm font-semibold">Items</span>
        <div className="flex items-center gap-2">
          <Combobox
            value=""
            onChange={(productId) => { if (productId) addFromCatalogue(productId); }}
            options={products.map((p) => ({
              value: p.id,
              label: p.name,
              hint: `₹${num(p.sellingPrice).toFixed(2)}`,
              keywords: `${p.hsnSac ?? ''} ${p.description ?? ''}`,
            }))}
            placeholder="Add from catalogue…"
            searchPlaceholder="Search catalogue…"
            emptyText="No product matches."
            ariaLabel="Add product from catalogue"
            className="w-56"
          />
          <Button
            size="sm" variant="outline"
            onClick={() => append({ productId: null, name: '', description: '', hsnSac: '', unit: 'NOS', quantity: 1, rate: 0, discountPct: 0, discountAmt: 0, gstRate: defaultGstRate, isOptional: false, includeInTotal: false })}
          >
            <Plus size={14} /> Custom item
          </Button>
        </div>
      </div>

      <datalist id="gst-rate-presets">
        {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r} />)}
      </datalist>

      {pickerError && (
        <p className="px-4 pt-2 text-xs text-red-600"><AlertTriangle size={12} className="mr-1 inline" />Product not found in catalogue.</p>
      )}
      {typeof typedErrors.items?.message === 'string' && (
        <p className="px-4 pt-2 text-xs text-red-600"><AlertTriangle size={12} className="mr-1 inline" />{typedErrors.items.message}</p>
      )}

      <div className="overflow-x-auto p-3">
        <div className="min-w-[820px]">
        <div className="mb-1.5 grid grid-cols-[auto_repeat(4,minmax(0,1fr))_repeat(3,5.5rem)_auto] items-center gap-1.5 px-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          <span />
          <span>Item</span>
          <span>HSN/SAC</span>
          <span>Unit</span>
          <span>Qty / Rate</span>
          <span>Disc %</span>
          <span>Flat ₹</span>
          <span>GST %</span>
          <span />
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
          <SortableContext items={fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
            {fields.map((field, i) => {
              const itemErr = (typedErrors.items as Array<{ name?: { message?: string }; quantity?: { message?: string } }> | undefined)?.[i];
              return (
                <SortableRow key={field.id} id={field.id}>
                  <div className="min-w-0">
                    <Input className="text-sm" placeholder="Item name" {...typedControl.register(`items.${i}.name` as const)} />
                    <Input className="mt-1 text-xs" placeholder="Description (optional)" {...typedControl.register(`items.${i}.description` as const)} />
                    <ItemOptionalControls control={typedControl} index={i} />
                    <FieldErrorOr itemErr={itemErr} />
                  </div>
                  <Input placeholder="HSN" {...typedControl.register(`items.${i}.hsnSac` as const)} />
                  <Input {...typedControl.register(`items.${i}.unit` as const)} />
                  <div>
                    <Input type="number" min="0" step="0.001" {...typedControl.register(`items.${i}.quantity` as const)} />
                    <Input className="mt-1" type="number" min="0" step="0.01" placeholder="Rate" {...typedControl.register(`items.${i}.rate` as const)} />
                  </div>
                  <Input type="number" min="0" max="100" step="0.01" {...typedControl.register(`items.${i}.discountPct` as const)} />
                  <Input type="number" min="0" step="0.01" {...typedControl.register(`items.${i}.discountAmt` as const)} />
                  <Input type="number" min="0" max="100" step="0.01" list="gst-rate-presets" {...typedControl.register(`items.${i}.gstRate` as const)} />
                  <div className="flex items-center">
                    <Button size="icon" variant="ghost" aria-label={`Duplicate item ${i + 1}`} onClick={() => duplicateRow(i)}>
                      <Copy size={13} className="text-slate-400" />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label={`Remove item ${i + 1}`} onClick={() => remove(i)}>
                      <Trash2 size={14} className="text-red-500" />
                    </Button>
                  </div>
                </SortableRow>
              );
            })}
          </SortableContext>
        </DndContext>
        {fields.length === 0 && (
          <p className="py-6 text-center text-sm text-slate-400">
            <Package size={16} className="mr-1 inline" />
            No items — add one from the catalogue or create a custom item.
          </p>
        )}
        </div>
      </div>
    </div>
  );
}

function ItemOptionalControls({ control, index }: { control: Control<ItemsForm>; index: number }) {
  const isOptional = useWatch({ control, name: `items.${index}.isOptional` });
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
      <label className="flex cursor-pointer items-center gap-1.5">
        <input type="checkbox" className="h-3 w-3 accent-blue-600" {...control.register(`items.${index}.isOptional` as const)} />
        Optional item
      </label>
      {isOptional && (
        <label className="flex cursor-pointer items-center gap-1.5 text-amber-600 dark:text-amber-400">
          <input type="checkbox" className="h-3 w-3 accent-amber-500" {...control.register(`items.${index}.includeInTotal` as const)} />
          Include in total
        </label>
      )}
    </div>
  );
}

function FieldErrorOr({ itemErr }: { itemErr?: { name?: { message?: string }; quantity?: { message?: string } } }) {
  const message = itemErr?.name?.message || itemErr?.quantity?.message;
  if (!message) return null;
  return <p className="mt-0.5 text-[11px] text-red-600">{message}</p>;
}
