import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  FileText, ReceiptIndianRupee, TrendingUp, CircleDollarSign, Download, Target, Clock,
  CheckCircle2, XCircle, Wallet, Sparkles, Copy, Loader2, RefreshCw,
} from 'lucide-react';
import { PiIcon } from 'lucide-react';
import {
  ComposedChart, Area, BarChart, Bar, LineChart, Line,
  PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { api } from '@/services/api';
import { PageHeader, StatCard, StatusBadge } from '@/components/ui/common';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Table, THead, TBody, TR, TH, TD } from '@/components/ui/table';
import { formatMoney, formatDate } from '@/lib/utils';
import { toast } from '@/store/toasts';

type Tab = 'sales' | 'gst' | 'expenses';

interface QuotationSalesReport {
  range: { from: string; to: string };
  kpis: {
    quotedTotal: number; quotationCount: number; averageValue: number;
    wonTotal: number; wonCount: number; conversionRate: number; valueConversionRate: number;
    draftCount: number; sentCount: number; acceptedCount: number; convertedCount: number;
    rejectedCount: number; expiredCount: number; totalCount: number; taxableTotal: number;
  };
  charts: {
    monthly: { month: string; quoted: number; won: number; count: number }[];
    status: { status: string; count: number; total: number }[];
  };
  topCustomers: { customerId: string; name: string; quotationCount: number; total: number; wonTotal: number }[];
  topProducts: { name: string; quantity: number; amount: number; count: number }[];
  recentQuotations: {
    id: string; number: string; customerName: string; date: string; validUntil: string | null;
    status: string; grandTotal: number;
  }[];
}

interface QuotationGstReport {
  summary: {
    quotationCount: number; taxable: number; cgst: number; sgst: number; igst: number;
    totalGst: number; quoted: number; chargesTax: number;
  };
  byMonth: { month: string; taxable: number; cgst: number; sgst: number; igst: number; total: number }[];
  byRate: { gstRate: number; taxable: number; cgst: number; sgst: number; igst: number; lineCount: number }[];
  byHsn: { hsnSac: string; taxable: number; cgst: number; sgst: number; igst: number; lineCount: number }[];
}

interface ExpensesReport {
  total: number; gstTotal: number; count: number;
  byCategory: { category: string; amount: number; gst: number; count: number }[];
  byMonth: { month: string; total: number; gst: number }[];
}

const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
};

type Preset = 'thisMonth' | 'last3' | 'thisFY' | 'last12' | 'all' | 'custom';

function presetRange(preset: Preset): { from: string; to: string } | null {
  const now = new Date();
  const to = new Date();
  to.setHours(23, 59, 59, 999);
  // Local-time formatting — toISOString would shift IST midnight back a day (UTC).
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  switch (preset) {
    case 'thisMonth': {
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: fmt(from), to: fmt(to) };
    }
    case 'last3': {
      const from = new Date(now.getFullYear(), now.getMonth() - 2, 1);
      return { from: fmt(from), to: fmt(to) };
    }
    case 'thisFY': {
      // Indian financial year: 1 April – 31 March.
      const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      const from = new Date(fyStartYear, 3, 1);
      const end = new Date(fyStartYear + 1, 2, 31, 23, 59, 59);
      return { from: fmt(from), to: fmt(end) };
    }
    case 'last12': {
      const from = new Date(now.getFullYear(), now.getMonth() - 11, 1);
      return { from: fmt(from), to: fmt(to) };
    }
    case 'all':
      return { from: '2000-01-01', to: fmt(to) };
    default:
      return null;
  }
}

const PIE_COLORS = ['#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#84cc16', '#6366f1', '#94a3b8'];

export default function ReportsPage() {
  const [tab, setTab] = useState<Tab>('sales');
  const [preset, setPreset] = useState<Preset>('last12');
  const [custom, setCustom] = useState<{ from: string; to: string }>(() => {
    const r = presetRange('last12')!;
    return r;
  });

  const range = useMemo(() => (preset === 'custom' ? custom : presetRange(preset)!), [preset, custom]);
  const qs = `from=${range.from}&to=${range.to}`;

  const sales = useQuery({
    queryKey: ['reports', 'sales', range],
    queryFn: () => api.get<QuotationSalesReport>(`/reports/quotations?${qs}`),
    enabled: tab === 'sales',
  });
  const gst = useQuery({
    queryKey: ['reports', 'quotations-gst', range],
    queryFn: () => api.get<QuotationGstReport>(`/reports/quotations/gst?${qs}`),
    enabled: tab === 'gst',
  });
  const expenses = useQuery({
    queryKey: ['reports', 'expenses', range],
    queryFn: () => api.get<ExpensesReport>(`/reports/expenses?${qs}`),
    enabled: tab === 'expenses',
  });

  const choosePreset = (p: Preset) => {
    setPreset(p);
    if (p === 'custom' && !custom.from) setCustom(presetRange('last12')!);
  };

  const tabs: { key: Tab; label: string; icon: typeof ReceiptIndianRupee }[] = [
    { key: 'sales', label: 'Quotation sales', icon: ReceiptIndianRupee },
    { key: 'gst', label: 'GST summary', icon: FileText },
    { key: 'expenses', label: 'Expenses', icon: Wallet },
  ];

  return (
    <div>
      <PageHeader
        title="Reports & Analytics"
        description="Quotation performance and GST summary — drafts and rejected quotations are excluded from totals."
        actions={
          <a href={api.downloadUrl(`/reports/quotations/export?kind=${tab}&${qs}`)} className="inline-flex" download>
            <Button variant="outline"><Download size={14} /> Export CSV</Button>
          </a>
        }
      />

      {/* Date range selector */}
      <div className="mb-4 flex flex-wrap items-end gap-3 card-surface p-3">
        <div className="flex flex-wrap gap-1">
          {([['thisMonth', 'This month'], ['last3', 'Last 3 months'], ['thisFY', 'This FY'], ['last12', 'Last 12 months'], ['all', 'All time']] as [Preset, string][]).map(([p, label]) => (
            <Button key={p} size="sm" variant={preset === p ? 'default' : 'outline'} onClick={() => choosePreset(p)}>
              {label}
            </Button>
          ))}
          <Button size="sm" variant={preset === 'custom' ? 'default' : 'outline'} onClick={() => choosePreset('custom')}>
            Custom
          </Button>
        </div>
        {preset === 'custom' && (
          <div className="flex items-end gap-2">
            <div>
              <Label className="text-[11px]">From</Label>
              <Input type="date" className="w-40" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            </div>
            <div>
              <Label className="text-[11px]">To</Label>
              <Input type="date" className="w-40" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
            </div>
          </div>
        )}
        <p className="ml-auto text-xs text-slate-400">
          {formatDate(range.from)} → {formatDate(range.to)}
        </p>
      </div>

      {/* Tabs */}
      <div className="mb-4 flex gap-1 border-b border-slate-200 dark:border-slate-700">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              tab === key
                ? 'border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-300'
                : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
            }`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {tab === 'sales' && <AiSummaryCard kind="sales" from={range.from} to={range.to} />}
      {tab === 'gst' && <AiSummaryCard kind="gst" from={range.from} to={range.to} />}
      {tab === 'expenses' && <AiSummaryCard kind="expenses" from={range.from} to={range.to} />}

      {tab === 'sales' && <SalesTab data={sales.data} isLoading={sales.isLoading} />}
      {tab === 'gst' && <GstTab data={gst.data} isLoading={gst.isLoading} />}
      {tab === 'expenses' && <ExpensesTab data={expenses.data} isLoading={expenses.isLoading} />}
    </div>
  );
}

interface AiSummary {
  kind: Tab;
  language: 'EN' | 'HINGLISH';
  summary: string;
  highlights: string[];
  source: 'ai' | 'template';
  aiConfigured: boolean;
  model: string;
  generatedAt: string;
}

/**
 * Plain-language summary of the active report. The backend writes it with an
 * LLM when a key is configured and with deterministic templates otherwise, so
 * this card is never empty or broken.
 */
function AiSummaryCard({ kind, from, to }: { kind: Tab; from: string; to: string }) {
  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<{ aiLanguage?: string }>('/settings'),
  });
  const [override, setOverride] = useState<'EN' | 'HINGLISH' | null>(null);
  const language = override ?? (settings.data?.aiLanguage === 'HINGLISH' ? 'HINGLISH' : 'EN');

  const summary = useQuery({
    queryKey: ['ai', 'report-summary', kind, from, to, language],
    queryFn: () => api.get<AiSummary>('/ai/report-summary', { kind, from, to, language }),
    staleTime: 30 * 60 * 1000,
    // Wait for the saved language preference so we don't generate twice.
    enabled: settings.isFetched || settings.isError,
  });

  const copy = async () => {
    if (!summary.data) return;
    const text = [summary.data.summary, '', ...summary.data.highlights.map((h) => `• ${h}`)].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Summary copied');
    } catch {
      toast.error('Could not copy', 'Your browser blocked clipboard access.');
    }
  };

  return (
    <div className="mb-4 rounded-lg border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-4 shadow-sm dark:border-violet-900/60 dark:from-violet-950/30 dark:to-slate-800">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-violet-600 text-white">
          <Sparkles size={13} />
        </span>
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Your report in plain language</h3>
        {summary.data && (
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
              summary.data.source === 'ai'
                ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-200'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
            }`}
            title={
              summary.data.source === 'ai'
                ? `Written by ${summary.data.model}`
                : 'Rule-based summary — add an AI key in Settings for tailored wording'
            }
          >
            {summary.data.source === 'ai' ? 'AI written' : 'Smart summary'}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <div className="flex overflow-hidden rounded-md border border-slate-300 dark:border-slate-600">
            {([['EN', 'EN'], ['HINGLISH', 'Hinglish']] as ['EN' | 'HINGLISH', string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setOverride(key)}
                className={`px-2 py-1 text-[11px] font-medium transition-colors ${
                  language === key
                    ? 'bg-violet-600 text-white'
                    : 'bg-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Button size="sm" variant="ghost" onClick={copy} disabled={!summary.data} title="Copy summary">
            <Copy size={13} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => summary.refetch()}
            disabled={summary.isFetching}
            title="Regenerate summary"
          >
            {summary.isFetching ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          </Button>
        </div>
      </div>

      {summary.isLoading && (
        <div className="space-y-2 py-1">
          <div className="h-3 w-11/12 animate-pulse rounded bg-violet-100 dark:bg-violet-900/30" />
          <div className="h-3 w-9/12 animate-pulse rounded bg-violet-100 dark:bg-violet-900/30" />
        </div>
      )}

      {summary.isError && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          Summary is not available right now.
          <Button size="sm" variant="outline" onClick={() => summary.refetch()}>Try again</Button>
        </div>
      )}

      {summary.data && (
        <>
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">{summary.data.summary}</p>
          {summary.data.highlights.length > 0 && (
            <ul className="mt-2 grid gap-x-6 gap-y-1 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
              {summary.data.highlights.map((h, i) => (
                <li key={i} className="flex gap-1.5">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-violet-500" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-slate-400">
            {summary.data.source === 'ai'
              ? `Generated by ${summary.data.model} · ${formatDate(summary.data.generatedAt)}`
              : 'Generated from your saved numbers — no invoice data leaves this server.'}
          </p>
        </>
      )}
    </div>
  );
}

function Loading({ label }: { label: string }) {
  return <div className="py-24 text-center text-sm text-slate-400">Loading {label}…</div>;
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card-surface p-4">
      <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</h3>
      {children}
    </div>
  );
}

// ─────────────────── Quotation sales ───────────────────

function SalesTab({ data, isLoading }: { data?: QuotationSalesReport; isLoading: boolean }) {
  if (isLoading || !data) return <Loading label="quotation report" />;
  const k = data.kpis;
  const hasData = k.quotedTotal > 0 || k.wonTotal > 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={FileText} label="Quoted value" value={formatMoney(k.quotedTotal)} sub={`${k.quotationCount} counted quotations`} tone="blue" />
        <StatCard icon={Target} label="Won value" value={formatMoney(k.wonTotal)} sub={`${k.wonCount} accepted / converted`} tone="emerald" />
        <StatCard icon={TrendingUp} label="Conversion" value={`${k.conversionRate}%`} sub={`${k.valueConversionRate}% by value`} tone="violet" />
        <StatCard icon={CircleDollarSign} label="Average quote" value={formatMoney(k.averageValue)} sub={`${k.totalCount} quotations incl. drafts`} tone="amber" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={FileText} label="Drafts" value={String(k.draftCount)} sub="not counted in totals" tone="slate" />
        <StatCard icon={Clock} label="Sent" value={String(k.sentCount)} sub="awaiting customer" tone="blue" />
        <StatCard icon={CheckCircle2} label="Accepted" value={String(k.acceptedCount + k.convertedCount)} sub={`${k.convertedCount} converted`} tone="emerald" />
        <StatCard icon={XCircle} label="Rejected / expired" value={String(k.rejectedCount + k.expiredCount)} sub={`${k.expiredCount} expired`} tone="red" />
      </div>

      <ChartCard title="Quoted vs won value (monthly)">
        {hasData ? (
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={data.charts.monthly}>
              <defs>
                <linearGradient id="gQuoted" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="gWon" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-slate-200 dark:text-slate-700" vertical={false} />
              <XAxis dataKey="month" tickFormatter={monthLabel} fontSize={11} tickLine={false} axisLine={false} />
              <YAxis fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))} width={44} />
              <Tooltip formatter={(v) => formatMoney(Number(v))} labelFormatter={(m) => monthLabel(String(m))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Area type="monotone" dataKey="quoted" stroke="#6366f1" fill="url(#gQuoted)" strokeWidth={2} name="Quoted" />
              <Area type="monotone" dataKey="won" stroke="#10b981" fill="url(#gWon)" strokeWidth={2} name="Won" />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <p className="py-16 text-center text-sm text-slate-400">No sent quotations in this period.</p>
        )}
      </ChartCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-hidden card-surface">
          <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">Top customers by quoted value</h3>
          {data.topCustomers.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">No quotations in this period.</p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Customer</TH>
                  <TH className="text-right">Quotes</TH>
                  <TH className="text-right">Quoted</TH>
                  <TH className="text-right">Won</TH>
                </TR>
              </THead>
              <TBody>
                {data.topCustomers.map((c) => (
                  <TR key={c.customerId}>
                    <TD>
                      <Link to={`/customers/${c.customerId}`} className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-400">{c.name}</Link>
                    </TD>
                    <TD className="text-right text-sm">{c.quotationCount}</TD>
                    <TD className="text-right text-sm">{formatMoney(c.total)}</TD>
                    <TD className="text-right font-medium text-emerald-600 dark:text-emerald-400">{formatMoney(c.wonTotal)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </div>

        <div className="overflow-hidden card-surface">
          <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">Quotation status breakdown</h3>
          {data.charts.status.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">No quotations in this period.</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(180, data.charts.status.length * 44 + 40)}>
              <BarChart data={data.charts.status} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-slate-200 dark:text-slate-700" horizontal={false} />
                <XAxis type="number" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="status" fontSize={10} tickLine={false} axisLine={false} width={90} />
                <Tooltip />
                <Bar dataKey="count" fill="#8b5cf6" radius={[0, 4, 4, 0]} name="Quotations" barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-hidden card-surface">
          <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">Top items</h3>
          {data.topProducts.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">No items in this period.</p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Item</TH>
                  <TH className="text-right">Lines</TH>
                  <TH className="text-right">Qty</TH>
                  <TH className="text-right">Amount</TH>
                </TR>
              </THead>
              <TBody>
                {data.topProducts.map((p) => (
                  <TR key={p.name}>
                    <TD className="text-sm font-medium">{p.name}</TD>
                    <TD className="text-right text-sm">{p.count}</TD>
                    <TD className="text-right text-sm">{p.quantity.toLocaleString('en-IN')}</TD>
                    <TD className="text-right font-medium">{formatMoney(p.amount)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </div>

        <div className="overflow-hidden card-surface">
          <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">Recent quotations</h3>
          {data.recentQuotations.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">Nothing here yet.</p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Quotation</TH>
                  <TH>Customer</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Total</TH>
                </TR>
              </THead>
              <TBody>
                {data.recentQuotations.map((q) => (
                  <TR key={q.id}>
                    <TD>
                      <Link to={`/quotations/${q.id}`} className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-400">{q.number}</Link>
                      <p className="text-[11px] text-slate-400">{formatDate(q.date)}</p>
                    </TD>
                    <TD className="text-sm">{q.customerName}</TD>
                    <TD><StatusBadge status={q.status} /></TD>
                    <TD className="text-right font-medium">{formatMoney(q.grandTotal)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────── GST summary ───────────────────

function GstTab({ data, isLoading }: { data?: QuotationGstReport; isLoading: boolean }) {
  if (isLoading || !data) return <Loading label="GST report" />;
  const s = data.summary;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={FileText} label="Taxable value" value={formatMoney(s.taxable)} sub={`${s.quotationCount} quotations`} tone="blue" />
        <StatCard icon={TrendingUp} label="CGST + SGST" value={formatMoney(s.cgst + s.sgst)} sub="intra-state output tax" tone="violet" />
        <StatCard icon={TrendingUp} label="IGST" value={formatMoney(s.igst)} sub="inter-state output tax" tone="emerald" />
        <StatCard icon={CircleDollarSign} label="Total GST" value={formatMoney(s.totalGst)} sub={`on ${formatMoney(s.quoted)} quoted`} tone="amber" />
      </div>

      <ChartCard title="GST by month">
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data.byMonth}>
            <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-slate-200 dark:text-slate-700" vertical={false} />
            <XAxis dataKey="month" tickFormatter={monthLabel} fontSize={11} tickLine={false} axisLine={false} />
            <YAxis fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))} width={44} />
            <Tooltip formatter={(v) => formatMoney(Number(v))} labelFormatter={(m) => monthLabel(String(m))} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="taxable" stroke="#3b82f6" strokeWidth={2} name="Taxable value" dot={false} />
            <Line type="monotone" dataKey="cgst" stroke="#8b5cf6" strokeWidth={2} name="CGST" dot={false} />
            <Line type="monotone" dataKey="sgst" stroke="#ec4899" strokeWidth={2} name="SGST" dot={false} />
            <Line type="monotone" dataKey="igst" stroke="#10b981" strokeWidth={2} name="IGST" dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="overflow-hidden card-surface">
        <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">Tax summary by rate</h3>
        {data.byRate.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-400">No taxed quotations in this period.</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>GST rate</TH>
                <TH className="text-right">Taxable value</TH>
                <TH className="text-right">CGST</TH>
                <TH className="text-right">SGST</TH>
                <TH className="text-right">IGST</TH>
                <TH className="text-right">Lines</TH>
              </TR>
            </THead>
            <TBody>
              {data.byRate.map((r) => (
                <TR key={r.gstRate}>
                  <TD className="text-sm font-medium">{r.gstRate}%</TD>
                  <TD className="text-right text-sm">{formatMoney(r.taxable)}</TD>
                  <TD className="text-right text-sm">{formatMoney(r.cgst)}</TD>
                  <TD className="text-right text-sm">{formatMoney(r.sgst)}</TD>
                  <TD className="text-right text-sm">{formatMoney(r.igst)}</TD>
                  <TD className="text-right text-xs text-slate-500">{r.lineCount}</TD>
                </TR>
              ))}
              <TR className="border-t-2 border-slate-200 dark:border-slate-700">
                <TD className="text-sm font-semibold">Total</TD>
                <TD className="text-right font-semibold">{formatMoney(data.byRate.reduce((a, r) => a + r.taxable, 0))}</TD>
                <TD className="text-right font-semibold">{formatMoney(data.byRate.reduce((a, r) => a + r.cgst, 0))}</TD>
                <TD className="text-right font-semibold">{formatMoney(data.byRate.reduce((a, r) => a + r.sgst, 0))}</TD>
                <TD className="text-right font-semibold">{formatMoney(data.byRate.reduce((a, r) => a + r.igst, 0))}</TD>
                <TD></TD>
              </TR>
            </TBody>
          </Table>
        )}
      </div>

      <div className="overflow-hidden card-surface">
        <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">HSN / SAC summary</h3>
        {data.byHsn.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-400">No HSN/SAC data in this period.</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>HSN / SAC</TH>
                <TH className="text-right">Taxable value</TH>
                <TH className="text-right">CGST</TH>
                <TH className="text-right">SGST</TH>
                <TH className="text-right">IGST</TH>
                <TH className="text-right">Lines</TH>
              </TR>
            </THead>
            <TBody>
              {data.byHsn.map((r) => (
                <TR key={r.hsnSac}>
                  <TD className="text-sm font-medium">{r.hsnSac}</TD>
                  <TD className="text-right text-sm">{formatMoney(r.taxable)}</TD>
                  <TD className="text-right text-sm">{formatMoney(r.cgst)}</TD>
                  <TD className="text-right text-sm">{formatMoney(r.sgst)}</TD>
                  <TD className="text-right text-sm">{formatMoney(r.igst)}</TD>
                  <TD className="text-right text-xs text-slate-500">{r.lineCount}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </div>
    </div>
  );
}

// ─────────────────── Expenses ───────────────────

function ExpensesTab({ data, isLoading }: { data?: ExpensesReport; isLoading: boolean }) {
  if (isLoading || !data) return <Loading label="expenses report" />;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard icon={Wallet} label="Total spend" value={formatMoney(data.total)} sub={`${data.count} expenses`} tone="red" />
        <StatCard icon={FileText} label="GST paid on spend" value={formatMoney(data.gstTotal)} sub="input tax credit eligible" tone="emerald" />
        <StatCard icon={PiIcon} label="Top category" value={data.byCategory[0]?.category ?? '—'} sub={data.byCategory[0] ? formatMoney(data.byCategory[0].amount) : ''} tone="amber" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Spend by category">
          {data.byCategory.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-400">No expenses in this period.</p>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={data.byCategory} dataKey="amount" nameKey="category" innerRadius={60} outerRadius={95} paddingAngle={2}>
                  {data.byCategory.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => formatMoney(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Monthly spend">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data.byMonth}>
              <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-slate-200 dark:text-slate-700" vertical={false} />
              <XAxis dataKey="month" tickFormatter={monthLabel} fontSize={11} tickLine={false} axisLine={false} />
              <YAxis fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))} width={44} />
              <Tooltip formatter={(v) => formatMoney(Number(v))} labelFormatter={(m) => monthLabel(String(m))} />
              <Bar dataKey="total" fill="#ef4444" radius={[4, 4, 0, 0]} name="Spend" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
        <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">Category breakdown</h3>
        {data.byCategory.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-400">No expenses in this period.</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Category</TH>
                <TH className="text-right">Entries</TH>
                <TH className="text-right">GST paid</TH>
                <TH className="text-right">Amount</TH>
                <TH className="text-right">Share</TH>
              </TR>
            </THead>
            <TBody>
              {data.byCategory.map((c) => (
                <TR key={c.category}>
                  <TD className="text-sm font-medium">{c.category}</TD>
                  <TD className="text-right text-sm">{c.count}</TD>
                  <TD className="text-right text-sm">{formatMoney(c.gst)}</TD>
                  <TD className="text-right font-medium">{formatMoney(c.amount)}</TD>
                  <TD className="text-right text-xs text-slate-500">
                    {data.total > 0 ? `${Math.round((c.amount / data.total) * 100)}%` : '—'}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </div>
    </div>
  );
}