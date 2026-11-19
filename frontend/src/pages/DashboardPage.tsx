import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FileText, Receipt, Wallet, Users, TrendingUp, ShoppingCart, IndianRupee, PieChart,
  Activity, Plus, ArrowRight, Clock3, CircleAlert, DatabaseBackup, Sparkles,
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart as RePieChart, Pie, Cell, Legend,
} from 'recharts';
import { api, ApiList } from '@/services/api';
import { formatMoney, formatDate, formatDateTime } from '@/lib/utils';
import { Skeleton } from '@/components/ui/card';
import { StatCard, PageHeader, StatusBadge, ErrorState } from '@/components/ui/common';
import { Button, buttonVariants } from '@/components/ui/button';
import { num, type Invoice } from '@/types/documents';
import RecordPaymentDialog from '@/components/documents/RecordPaymentDialog';
import ReminderDraftsDialog from '@/components/documents/ReminderDraftsDialog';

interface DashboardData {
  cards: {
    quotationsToday: number;
    invoicesToday: number;
    pendingPayments: number;
    totalCustomers: number;
    totalSuppliers: number;
    totalProducts: number;
    totalSales: number;
    invoiceCount: number;
    totalPurchaseOrders: number;
    totalPurchases: number;
    outstanding: number;
    overdueInvoices: number;
    monthlyRevenue: number;
    activeQuotations: number;
    acceptedQuotations: number;
    conversionRate: number;
  };
  charts: {
    monthlySales: { month: string; total: number }[];
    monthlyPurchases: { month: string; total: number }[];
    monthlyCollections: { month: string; total: number }[];
    invoiceStatus: { status: string; count: number; total: number }[];
  };
  recentActivities: { id: string; action: string; entity: string; summary: string | null; createdAt: string }[];
}

const PIE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#64748b'];

const quickActions = [
  { to: '/quotations/new', label: 'New Quotation', icon: FileText, tone: 'bg-blue-600' },
  { to: '/invoices/new', label: 'New Invoice', icon: Receipt, tone: 'bg-emerald-600' },
  { to: '/purchase-orders/new', label: 'New PO', icon: ShoppingCart, tone: 'bg-violet-600' },
  { to: '/proforma-invoices/new', label: 'New Proforma', icon: FileText, tone: 'bg-sky-600' },
  { to: '/delivery-notes/new', label: 'New Delivery Note', icon: PackageIcon, tone: 'bg-amber-600' },
  { to: '/receipts/new', label: 'New Receipt', icon: Wallet, tone: 'bg-rose-600' },
];

function PackageIcon(props: { size?: number; className?: string }) {
  return <ShoppingCart {...props} />;
}

/** Shows a reminder banner when Settings says auto-backup is on and the last backup is stale. */
function BackupReminder() {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('qb-backup-reminder-dismissed') === new Date().toDateString());
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.get<{ autoBackup: boolean; backupFrequency: string | null }>('/settings') });
  const history = useQuery({ queryKey: ['backup', 'history'], queryFn: () => api.get<{ status: string; createdAt: string }[]>('/backup/history') });

  if (!settings.data?.autoBackup || dismissed) return null;

  const hours = settings.data.backupFrequency === 'DAILY' ? 24 : settings.data.backupFrequency === 'MONTHLY' ? 24 * 30 : 24 * 7;
  const lastSuccess = history.data?.find((h) => h.status === 'SUCCESS');
  const stale = !lastSuccess || Date.now() - new Date(lastSuccess.createdAt).getTime() > hours * 3600_000;
  if (!stale || history.isLoading) return null;

  const dismiss = () => {
    localStorage.setItem('qb-backup-reminder-dismissed', new Date().toDateString());
    setDismissed(true);
  };

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 shadow-sm dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
      <span className="flex items-center gap-2">
        <DatabaseBackup size={16} />
        It's been a while since your last backup — download a fresh copy to be safe.
      </span>
      <span className="flex items-center gap-2">
        <Link to="/backup" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Backup now</Link>
        <Button variant="ghost" size="sm" onClick={dismiss}>Dismiss</Button>
      </span>
    </div>
  );
}

/** Overdue invoices panel with a one-click Record Payment action. */
function NeedsAttention() {
  const [paying, setPaying] = useState<Invoice | null>(null);
  // null = closed, [] = all overdue invoices, [id] = a single invoice.
  const [drafting, setDrafting] = useState<string[] | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['invoices', 'overdue', 'attention'],
    queryFn: () => api.get<ApiList<Invoice>>('/invoices?status=OVERDUE&limit=5&sort=date&order=desc'),
  });

  if (isLoading) return null;
  const overdue = data?.items ?? [];
  if (overdue.length === 0) return null;
  const totalOverdue = overdue.reduce((s, inv) => s + num(inv.balanceDue), 0);

  return (
    <>
      <div className="rounded-lg border border-red-200 bg-red-50/60 shadow-sm dark:border-red-900/60 dark:bg-red-900/15">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-200/70 px-4 py-2.5 dark:border-red-900/40">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-200">
            <CircleAlert size={15} /> Needs attention · {overdue.length} overdue invoice{overdue.length > 1 ? 's' : ''}
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-red-700 dark:text-red-300">{formatMoney(totalOverdue)} pending</span>
            <Button size="sm" variant="outline" onClick={() => setDrafting([])}>
              <Sparkles size={13} /> Draft reminders
            </Button>
          </div>
        </div>
        <ul className="divide-y divide-red-200/60 dark:divide-red-900/40">
          {overdue.map((inv) => (
            <li key={inv.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
              <Link to={`/invoices/${inv.id}`} className="font-medium text-slate-800 hover:text-blue-600 hover:underline dark:text-slate-100">
                {inv.number}
              </Link>
              <span className="min-w-0 flex-1 truncate text-slate-500 dark:text-slate-400">{inv.customerSnapshot?.name}</span>
              <span className="text-xs text-slate-400 dark:text-slate-500">due {formatDate(inv.dueDate ?? inv.date)}</span>
              <span className="w-24 text-right font-semibold text-slate-800 dark:text-slate-100">{formatMoney(num(inv.balanceDue))}</span>
              <Button size="sm" variant="ghost" title={`Draft reminder for ${inv.number}`} onClick={() => setDrafting([inv.id])}>
                <Sparkles size={13} />
              </Button>
              <Button size="sm" variant="outline" onClick={() => setPaying(inv)}>
                <Wallet size={13} /> Record payment
              </Button>
            </li>
          ))}
        </ul>
        <div className="px-4 py-2">
          <Link to="/invoices?status=OVERDUE" className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
            View all overdue invoices →
          </Link>
        </div>
      </div>
      <RecordPaymentDialog open={!!paying} onClose={() => setPaying(null)} fixedInvoice={paying} />
      <ReminderDraftsDialog
        open={drafting !== null}
        onClose={() => setDrafting(null)}
        invoiceIds={drafting && drafting.length > 0 ? drafting : undefined}
      />
    </>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DashboardData>('/dashboard'),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-64" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorState
        title="Could not load dashboard"
        message={`${(error as Error)?.message ?? 'Unknown error'}. Check that the backend is running, then retry.`}
        onRetry={() => refetch()}
        retrying={isRefetching}
        className="mt-8"
      />
    );
  }

  const c = data.cards;
  const monthLabel = (m: string) => {
    const [y, mo] = m.split('-');
    return new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(new Date(Number(y), Number(mo) - 1));
  };
  const sales = data.charts.monthlySales.map((d) => ({ ...d, label: monthLabel(d.month), amount: c.totalSales }));
  const purchases = data.charts.monthlyPurchases.map((d) => ({ ...d, label: monthLabel(d.month) }));
  const collections = data.charts.monthlyCollections.map((d) => ({ ...d, label: monthLabel(d.month) }));
  const statusPie = data.charts.invoiceStatus.filter((s) => s.count > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={`Live business overview · ${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`}
      />

      <BackupReminder />

      <NeedsAttention />

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {quickActions.map(({ to, label, icon: Icon, tone }) => (
          <button
            key={to}
            onClick={() => navigate(to)}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-blue-400 hover:shadow dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <span className={`flex h-6 w-6 items-center justify-center rounded text-white ${tone}`}>
              <Icon size={13} />
            </span>
            {label}
          </button>
        ))}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={FileText} label="Today's Quotations" value={c.quotationsToday} sub={`${c.activeQuotations} active`} tone="blue" to="/quotations" />
        <StatCard icon={Receipt} label="Today's Invoices" value={c.invoicesToday} sub={`${c.invoiceCount} all time`} tone="emerald" to="/invoices" />
        <StatCard icon={Wallet} label="Pending Payments" value={c.pendingPayments} sub={`${c.overdueInvoices} overdue`} tone={c.pendingPayments > 0 ? 'amber' : 'slate'} to="/invoices?status=UNPAID" />
        <StatCard icon={Users} label="Total Customers" value={c.totalCustomers} sub={`${c.totalSuppliers} suppliers · ${c.totalProducts} products`} tone="violet" to="/customers" />
        <StatCard icon={TrendingUp} label="Total Sales" value={formatMoney(c.totalSales)} tone="emerald" to="/reports" />
        <StatCard icon={ShoppingCart} label="Purchase Orders" value={c.totalPurchaseOrders} sub={formatMoney(c.totalPurchases)} tone="violet" to="/purchase-orders" />
        <StatCard icon={IndianRupee} label="Outstanding Amount" value={formatMoney(c.outstanding)} tone={c.outstanding > 0 ? 'red' : 'slate'} to="/invoices" />
        <StatCard icon={PieChart} label="Quotation Conversion" value={`${c.conversionRate}%`} sub={`${c.acceptedQuotations} accepted`} tone="blue" to="/quotations" />
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Monthly Sales</h3>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={sales}>
              <defs>
                <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#94a3b8" />
              <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" width={70} tickFormatter={(v) => formatMoney(v).replace('₹', '₹')} />
              <Tooltip formatter={(v: number) => formatMoney(v)} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              <Area type="monotone" dataKey="total" stroke="#3b82f6" fill="url(#salesGrad)" strokeWidth={2} name="Sales" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Monthly Purchases</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={purchases}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#94a3b8" />
              <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" width={70} />
              <Tooltip formatter={(v: number) => formatMoney(v)} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              <Bar dataKey="total" fill="#8b5cf6" radius={[4, 4, 0, 0]} name="Purchases" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Payment Collection</h3>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={collections}>
              <defs>
                <linearGradient id="collGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#94a3b8" />
              <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" width={70} />
              <Tooltip formatter={(v: number) => formatMoney(v)} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              <Area type="monotone" dataKey="total" stroke="#10b981" fill="url(#collGrad)" strokeWidth={2} name="Collected" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Revenue Overview · Invoices by status</h3>
          {statusPie.length === 0 ? (
            <div className="flex h-[240px] flex-col items-center justify-center text-center">
              <Plus size={22} className="mb-2 text-slate-300" />
              <p className="text-sm text-slate-500">No invoices yet</p>
              <Button size="sm" variant="outline" className="mt-3" onClick={() => navigate('/invoices/new')}>
                Create your first invoice
              </Button>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <RePieChart>
                <Pie data={statusPie} dataKey="count" nameKey="status" innerRadius={55} outerRadius={85} paddingAngle={2}>
                  {statusPie.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Legend formatter={(v: string) => <span style={{ fontSize: 11 }}>{v.replace(/_/g, ' ').toLowerCase()}</span>} />
                <Tooltip formatter={(v: number, n: string) => [`${v} invoices`, n.replace(/_/g, ' ').toLowerCase()]} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              </RePieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Recent activity */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-700">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <Activity size={15} /> Recent Activities
          </h3>
          <Link to="/reports" className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
            View reports <ArrowRight size={12} />
          </Link>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-700">
          {data.recentActivities.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <Clock3 size={20} className="text-slate-300" />
              <p className="text-sm text-slate-500">No activity yet — create your first document to get started.</p>
            </div>
          ) : (
            data.recentActivities.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                    {a.action}
                  </span>
                  <p className="truncate text-sm text-slate-600 dark:text-slate-300">{a.summary ?? a.entity}</p>
                </div>
                <span className="shrink-0 text-xs text-slate-400">{formatDateTime(a.createdAt)}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {(c.overdueInvoices > 0 || c.pendingPayments > 0) && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200">
          <CircleAlert size={17} className="mt-0.5 shrink-0" />
          <p>
            {c.overdueInvoices > 0
              ? `You have ${c.overdueInvoices} overdue invoice${c.overdueInvoices > 1 ? 's' : ''} worth ${formatMoney(c.outstanding)} outstanding.`
              : `You have ${c.pendingPayments} invoice${c.pendingPayments > 1 ? 's' : ''} awaiting payment.`}
            {' '}
            <Link to="/invoices?status=UNPAID" className="font-semibold underline">Review pending payments</Link>
          </p>
        </div>
      )}
    </div>
  );
}
