import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Input, Select, Textarea, Label, FieldError } from '@/components/ui/input';
import { formatMoney } from '@/lib/utils';
import { num, type Customer, type Invoice } from '@/types/documents';
import { toast } from '@/store/toasts';

const MODES = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER'] as const;

export interface AllocateRow {
  invoiceId: string;
  amount: number;
}

/**
 * Record a payment and allocate it against open invoices. Opened either from
 * an invoice (fixed invoice) or the receipts page (customer + invoice picker).
 */
export default function RecordPaymentDialog({
  open,
  onClose,
  fixedInvoice,
  presetCustomerId,
}: {
  open: boolean;
  onClose: () => void;
  fixedInvoice?: Invoice | null;
  presetCustomerId?: string | null;
}) {
  const qc = useQueryClient();
  const [customerId, setCustomerId] = useState(presetCustomerId ?? fixedInvoice?.customerId ?? '');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<(typeof MODES)[number]>('UPI');
  const [transactionRef, setTransactionRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [rows, setRows] = useState<AllocateRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const { data: customers } = useQuery({
    queryKey: ['customers', 'all'],
    queryFn: () => api.get<{ items: Customer[] }>('/customers?limit=100&sort=name&order=asc'),
    enabled: open && !fixedInvoice,
  });

  // Open invoices of the selected customer (UNPAID + PARTIALLY_PAID).
  const unpaid = useQuery({
    queryKey: ['invoices', 'open', customerId],
    queryFn: () => api.get<{ items: Invoice[] }>('/invoices?limit=100&sort=date&order=desc&status=UNPAID&customerId=' + customerId),
    enabled: open && Boolean(customerId),
  });
  const partial = useQuery({
    queryKey: ['invoices', 'partial', customerId],
    queryFn: () => api.get<{ items: Invoice[] }>('/invoices?limit=100&sort=date&order=desc&status=PARTIALLY_PAID&customerId=' + customerId),
    enabled: open && Boolean(customerId),
  });
  const overdue = useQuery({
    queryKey: ['invoices', 'overdue', customerId],
    queryFn: () => api.get<{ items: Invoice[] }>('/invoices?limit=100&sort=date&order=desc&status=OVERDUE&customerId=' + customerId),
    enabled: open && Boolean(customerId),
  });
  const openInvoices = useMemo(
    () => [...(unpaid.data?.items ?? []), ...(partial.data?.items ?? []), ...(overdue.data?.items ?? [])].filter((i) => !fixedInvoice || i.id === fixedInvoice.id),
    [unpaid.data, partial.data, overdue.data, fixedInvoice],
  );

  useEffect(() => {
    if (open) {
      setCustomerId(presetCustomerId ?? fixedInvoice?.customerId ?? '');
      setAmount(fixedInvoice ? String(num(fixedInvoice.balanceDue)) : '');
      setMode('UPI');
      setTransactionRef('');
      setRemarks('');
      setRows(fixedInvoice && num(fixedInvoice.balanceDue) > 0 ? [{ invoiceId: fixedInvoice.id, amount: num(fixedInvoice.balanceDue) }] : []);
      setError(null);
    }
  }, [open, fixedInvoice, presetCustomerId]);

  const allocated = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const receiptAmount = Number(amount) || 0;
  const unallocated = receiptAmount - allocated;

  const allocate = (invoiceId: string, value: string) => {
    const amt = Number(value) || 0;
    setRows((prev) => {
      const existing = prev.find((r) => r.invoiceId === invoiceId);
      if (!existing && amt > 0) return [...prev, { invoiceId, amount: amt }];
      if (existing && amt <= 0) return prev.filter((r) => r.invoiceId !== invoiceId);
      return prev.map((r) => (r.invoiceId === invoiceId ? { ...r, amount: amt } : r));
    });
  };

  const save = useMutation({
    mutationFn: () =>
      api.post('/receipts', {
        customerId,
        mode,
        amount: receiptAmount,
        transactionRef: transactionRef || null,
        remarks: remarks || null,
        allocations: rows.map((r) => ({ invoiceId: r.invoiceId, amount: r.amount })),
      }),
    onSuccess: () => {
      toast.success('Payment recorded');
      qc.invalidateQueries({ queryKey: ['receipts'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['invoice'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (e) => setError((e as ApiError).message),
  });

  const submit = () => {
    if (!customerId) return setError('Select a customer.');
    if (receiptAmount <= 0) return setError('Enter a receipt amount greater than 0.');
    if (unallocated < -0.001) return setError('Allocated amounts exceed the receipt total.');
    setError(null);
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent title="Record payment" description="Allocate the received amount against open invoices; anything left is held on account." className="max-w-2xl">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Customer *</Label>
            {fixedInvoice ? (
              <Input readOnly value={fixedInvoice.customerSnapshot?.name ?? ''} />
            ) : (
              <Select
                value={customerId}
                onChange={(e) => { setCustomerId(e.target.value); setRows([]); }}
              >
                <option value="">— Select customer —</option>
                {customers?.items.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            )}
          </div>
          <div>
            <Label>Amount Received (₹) *</Label>
            <Input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div>
            <Label>Payment Mode</Label>
            <Select value={mode} onChange={(e) => setMode(e.target.value as (typeof MODES)[number])}>
              {MODES.map((m) => (
                <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Transaction Ref / Cheque No.</Label>
            <Input value={transactionRef} onChange={(e) => setTransactionRef(e.target.value)} placeholder="UTR / cheque number" />
          </div>

          {customerId && (
            <div className="sm:col-span-2">
              <Label>Allocate against invoices</Label>
              {openInvoices.length === 0 ? (
                <p className="mt-1 rounded border border-slate-100 p-2 text-xs text-slate-400 dark:border-slate-700">
                  {fixedInvoice ? 'Nothing due on this invoice.' : 'No open invoices for this customer — the payment will be kept on account.'}
                </p>
              ) : (
                <div className="mt-1 space-y-1.5">
                  {openInvoices.map((inv) => {
                    const row = rows.find((r) => r.invoiceId === inv.id);
                    return (
                      <div key={inv.id} className="flex items-center gap-2 text-xs">
                        <span className="w-28 font-medium">{inv.number}</span>
                        <span className="flex-1 text-slate-500">due {formatMoney(num(inv.balanceDue))}</span>
                        <Input
                          type="number" min="0" step="0.01" className="w-32"
                          placeholder="0"
                          value={row ? String(row.amount) : ''}
                          max={num(inv.balanceDue)}
                          onChange={(e) => allocate(inv.id, e.target.value)}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div>
            <Label>Remarks</Label>
            <Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </div>
          <div className="rounded border border-slate-100 p-2 text-xs dark:border-slate-700">
            <div className="flex justify-between"><span className="text-slate-500">Receipt</span><span className="font-medium">{formatMoney(receiptAmount)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Allocated</span><span className="font-medium">{formatMoney(allocated)}</span></div>
            <div className="flex justify-between">
              <span className="text-slate-500">On account (unallocated)</span>
              <span className={`font-medium ${unallocated < -0.001 ? 'text-red-600' : ''}`}>{formatMoney(Math.max(0, unallocated))}</span>
            </div>
          </div>
        </div>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Record payment'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
