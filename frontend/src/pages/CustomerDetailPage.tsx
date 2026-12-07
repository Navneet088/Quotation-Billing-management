import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Phone, Mail, MapPin, FileText, Receipt, Wallet, FileMinus } from 'lucide-react';
import { api } from '@/services/api';
import { formatMoney, formatDate, formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, Skeleton, Badge } from '@/components/ui/card';
import { PageHeader, StatusBadge } from '@/components/ui/common';
import { Table, THead, TBody, TR, TH, TD } from '@/components/ui/table';
import type { Customer } from './CustomersPage';

interface CustomerDetail extends Customer {
  totals: { invoiced: number; received: number; outstanding: number };
  recent: {
    quotations: { id: string; number: string; date: string; status: string; grandTotal: number }[];
    invoices: { id: string; number: string; date: string; status: string; grandTotal: number; balanceDue: number }[];
    receipts: { id: string; number: string; date: string; mode: string; amount: number }[];
    creditNotes: { id: string; number: string; date: string; reason: string | null; grandTotal: number }[];
  };
  ledger: { id: string; type: string; date: string; debit: number; credit: number; narration: string | null }[];
}

export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, error } = useQuery({
    queryKey: ['customer', id],
    queryFn: () => api.get<CustomerDetail>(`/customers/${id}`),
    enabled: !!id,
  });

  if (isLoading) {
    return <div className="space-y-4"><Skeleton className="h-9 w-64" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  }
  if (error || !data) {
    return <p className="text-sm text-red-600">Could not load customer: {(error as Error)?.message}</p>;
  }

  const t = data.totals;

  return (
    <div className="space-y-5">
      <Link to="/customers" className="flex items-center gap-1 text-sm text-slate-500 hover:text-blue-600 dark:text-slate-400">
        <ArrowLeft size={14} /> Back to customers
      </Link>

      <PageHeader
        title={data.name}
        description={[data.customerType, data.gstin].filter(Boolean).join(' · ') || 'No GSTIN on record'}
        actions={
          <>
            <Link to="/quotations/new"><Button variant="outline"><FileText size={14} /> New quotation</Button></Link>
            <Link to="/invoices/new"><Button><Receipt size={14} /> New invoice</Button></Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Contact</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
            {data.contactPerson && <p><span className="text-slate-400">Person:</span> {data.contactPerson}</p>}
            <p className="flex items-center gap-2"><Phone size={13} className="text-slate-400" /> {data.mobile ?? '—'}</p>
            {data.alternateMobile && <p className="flex items-center gap-2"><Phone size={13} className="text-slate-400" /> {data.alternateMobile} <span className="text-xs text-slate-400">(alt)</span></p>}
            <p className="flex items-center gap-2"><Mail size={13} className="text-slate-400" /> {data.email ?? '—'}</p>
            <p className="flex items-start gap-2"><MapPin size={13} className="mt-0.5 text-slate-400" /> <span>{data.billingAddress ?? '—'}</span></p>
            {data.shippingAddress && <p className="text-xs text-slate-400">Shipping: {data.shippingAddress}</p>}
            {data.notes && <p className="rounded bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">{data.notes}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Financial summary</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Total invoiced</span><span className="font-medium">{formatMoney(t.invoiced)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Total received</span><span className="font-medium text-emerald-600">{formatMoney(t.received)}</span></div>
            <div className="flex justify-between border-t border-slate-100 pt-2 dark:border-slate-700">
              <span className="text-slate-500">Outstanding</span>
              <span className={`font-semibold ${(t.outstanding ?? 0) > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{formatMoney(t.outstanding)}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Customer ledger (latest)</CardTitle></CardHeader>
          <CardContent>
            {data.ledger.length === 0 ? (
              <p className="text-xs text-slate-400">No ledger entries yet.</p>
            ) : (
              <div className="max-h-52 space-y-1.5 overflow-y-auto text-xs">
                {data.ledger.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-slate-700">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-600 dark:text-slate-300">{l.type.replace(/_/g, ' ').toLowerCase()}</p>
                      <p className="truncate text-slate-400">{formatDate(l.date)}{l.narration ? ` · ${l.narration}` : ''}</p>
                    </div>
                    <span className={l.credit > 0 ? 'font-medium text-emerald-600' : 'font-medium text-red-600'}>
                      {l.credit > 0 ? '+' : '−'}{formatMoney(l.credit || l.debit)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Receipt size={14} /> Recent invoices</CardTitle></CardHeader>
          {data.recent.invoices.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-slate-400">No invoices recorded for this customer.</p>
          ) : (
            <Table>
              <THead><TR><TH>Number</TH><TH>Date</TH><TH>Status</TH><TH className="text-right">Total</TH></TR></THead>
              <TBody>
                {data.recent.invoices.map((i) => (
                  <TR key={i.id}>
                    <TD><Link to={`/invoices/${i.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{i.number}</Link></TD>
                    <TD>{formatDate(i.date)}</TD>
                    <TD><StatusBadge status={i.status} /></TD>
                    <TD className="text-right">{formatMoney(i.grandTotal)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><FileText size={14} /> Recent quotations</CardTitle></CardHeader>
          {data.recent.quotations.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-slate-400">No quotations recorded for this customer.</p>
          ) : (
            <Table>
              <THead><TR><TH>Number</TH><TH>Date</TH><TH>Status</TH><TH className="text-right">Total</TH></TR></THead>
              <TBody>
                {data.recent.quotations.map((q) => (
                  <TR key={q.id}>
                    <TD><Link to={`/quotations/${q.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{q.number}</Link></TD>
                    <TD>{formatDate(q.date)}</TD>
                    <TD><StatusBadge status={q.status} /></TD>
                    <TD className="text-right">{formatMoney(q.grandTotal)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Wallet size={14} /> Payment receipts</CardTitle></CardHeader>
          {data.recent.receipts.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-slate-400">No receipts recorded for this customer.</p>
          ) : (
            <Table>
              <THead><TR><TH>Number</TH><TH>Date</TH><TH>Mode</TH><TH className="text-right">Amount</TH></TR></THead>
              <TBody>
                {data.recent.receipts.map((r) => (
                  <TR key={r.id}>
                    <TD><Link to={`/receipts/${r.id}`} className="font-medium text-blue-700 hover:underline dark:text-blue-400">{r.number}</Link></TD>
                    <TD>{formatDate(r.date)}</TD>
                    <TD><Badge variant="secondary">{r.mode.toLowerCase()}</Badge></TD>
                    <TD className="text-right text-emerald-600">{formatMoney(r.amount)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><FileMinus size={14} /> Credit notes</CardTitle></CardHeader>
          {data.recent.creditNotes.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-slate-400">No credit notes for this customer.</p>
          ) : (
            <Table>
              <THead><TR><TH>Number</TH><TH>Date</TH><TH>Reason</TH><TH className="text-right">Amount</TH></TR></THead>
              <TBody>
                {data.recent.creditNotes.map((n) => (
                  <TR key={n.id}>
                    <TD className="font-medium">{n.number}</TD>
                    <TD>{formatDate(n.date)}</TD>
                    <TD className="text-xs">{n.reason ?? '—'}</TD>
                    <TD className="text-right">{formatMoney(n.grandTotal)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </div>
    </div>
  );
}
