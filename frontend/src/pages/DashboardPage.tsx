import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FileText, Plus, ArrowRight, ArrowUpRight, Users, Boxes, TrendingUp, IndianRupee,
  Clock3, CheckCircle2, XCircle, AlertTriangle, Send, FileEdit, Activity, CalendarDays,
} from 'lucide-react';
import { api } from '@/services/api';
import { formatMoney, formatDate, formatDateTime, cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/card';
import { StatCard, ErrorState, StatusBadge } from '@/components/ui/common';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { num } from '@/types/documents';
import { useT, type TranslationKey } from '@/lib/i18n';

interface RecentQuotation {
  id: string;
  number: string;
  date: string;
  validUntil: string | null;
  status: string;
  grandTotal: string | number;
  subject: string | null;
  customerName: string | null;
}

interface DashboardData {
  cards: {
    totalQuotations: number;
    totalQuotationValue: string | number;
    quotationStatusCounts: Record<'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED', number>;
    totalCustomers: number;
    totalProducts: number;
    activeQuotations: number;
    acceptedQuotations: number;
    conversionRate: number;
  };
  recentQuotations: RecentQuotation[];
  recentActivities: { id: string; action: string; entity: string; summary: string | null; createdAt: string }[];
}

type RangeKey = 'today' | 'week' | 'month' | 'year' | 'custom';

const RANGE_LABELS: { key: RangeKey; labelKey: TranslationKey }[] = [
  { key: 'today', labelKey: 'today' },
  { key: 'week', labelKey: 'thisWeek' },
  { key: 'month', labelKey: 'thisMonth' },
  { key: 'year', labelKey: 'thisYear' },
  { key: 'custom', labelKey: 'customRange' },
];

function isoDate(d: Date) {
  // Local date parts — `toISOString()` would shift IST dates back a day.
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function rangeToDates(key: RangeKey, customFrom: string, customTo: string): { from?: string; to?: string } {
  const now = new Date();
  if (key === 'today') {
    return { from: isoDate(now), to: isoDate(now) };
  }
  if (key === 'week') {
    const start = new Date(now);
    const day = (now.getDay() + 6) % 7; // Monday as start
    start.setDate(now.getDate() - day);
    return { from: isoDate(start), to: isoDate(now) };
  }
  if (key === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: isoDate(start), to: isoDate(now) };
  }
  if (key === 'year') {
    const start = new Date(now.getFullYear(), 0, 1);
    return { from: isoDate(start), to: isoDate(now) };
  }
  return { from: customFrom || undefined, to: customTo || undefined };
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { t, lang } = useT();
  const [rangeKey, setRangeKey] = useState<RangeKey>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const range = useMemo(() => rangeToDates(rangeKey, customFrom, customTo), [rangeKey, customFrom, customTo]);

  const query = new URLSearchParams({
    ...(range.from ? { from: range.from } : {}),
    ...(range.to ? { to: range.to } : {}),
  }).toString();

  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ['dashboard', query],
    queryFn: () => api.get<DashboardData>(`/dashboard${query ? `?${query}` : ''}`),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-64" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 7 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
        <Skeleton className="h-72" />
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
  const sc = c.quotationStatusCounts;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('goodMorning') : hour < 17 ? t('goodAfternoon') : t('goodEvening');
  const today = new Date().toLocaleDateString(lang === 'HI' ? 'hi-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const quickActions = [
    { to: '/quotations/new', label: t('newQuotation'), icon: FileText, tone: 'from-blue-500 to-indigo-600' },
    { to: '/customers?new=1', label: `+ ${t('customer')}`, icon: Users, tone: 'from-cyan-400 to-blue-600' },
    { to: '/products?new=1', label: `+ ${t('items')}`, icon: Boxes, tone: 'from-indigo-400 to-violet-600' },
    { to: '/quotations', label: t('viewAll'), icon: ArrowRight, tone: 'from-emerald-400 to-teal-600' },
  ];

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-950 p-6 text-white shadow-glow md:p-8">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.12]" />
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-blue-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-fuchsia-500/20 blur-3xl" />

        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-200 backdrop-blur">
              <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-emerald-400" /> {t('quotationOverview')}
            </span>
            <h1 className="mt-3 font-display text-2xl font-bold tracking-tight md:text-3xl">
              {greeting}, {t('owner')} <span className="inline-block animate-float">👋</span>
            </h1>
            <p className="mt-1.5 text-sm text-slate-300">{today} · {t('dashboardSubtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/quotations/new" className={buttonVariants({ size: 'lg', className: 'shadow-lg shadow-blue-900/40' })}>
              <Plus size={16} /> {t('newQuotation')}
            </Link>
            <Link to="/quotations" className={buttonVariants({ variant: 'outline', size: 'lg', className: 'border-white/20 bg-white/10 text-white hover:border-white/30 hover:bg-white/20 hover:text-white dark:border-white/20 dark:bg-white/10 dark:text-white dark:hover:bg-white/20' })}>
              {t('quotations')} <ArrowRight size={15} />
            </Link>
          </div>
        </div>

        <div className="relative mt-6 grid gap-3 sm:grid-cols-3">
          {[
            { label: t('totalQuotations'), value: c.totalQuotations },
            { label: t('totalValue'), value: formatMoney(num(c.totalQuotationValue)) },
            { label: t('conversionRate'), value: `${c.conversionRate}%` },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 backdrop-blur">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{s.label}</p>
              <p className="mt-1 font-display text-xl font-bold text-white">{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Date range */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          <CalendarDays size={14} /> {t('period')}
        </span>
        {RANGE_LABELS.map(({ key, labelKey }) => (
          <button
            key={key}
            onClick={() => setRangeKey(key)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              rangeKey === key
                ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-600/60',
            )}
          >
            {t(labelKey)}
          </button>
        ))}
        {rangeKey === 'custom' && (
          <div className="flex items-center gap-2">
            <Input type="date" className="h-8 w-36" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
            <span className="text-xs text-slate-400">to</span>
            <Input type="date" className="h-8 w-36" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
          </div>
        )}
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {quickActions.map(({ to, label, icon: Icon, tone }) => (
          <button
            key={to}
            onClick={() => navigate(to)}
            className="group flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/90 px-3.5 py-3 text-xs font-semibold text-slate-700 shadow-soft backdrop-blur-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-lift dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:border-blue-600/50"
          >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg ${tone}`}>
              <Icon size={16} />
            </span>
            <span className="text-left text-[11px] font-semibold leading-tight sm:text-xs">{label}</span>
          </button>
        ))}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={FileText} label={t('totalQuotations')} value={c.totalQuotations} tone="blue" to="/quotations" />
        <StatCard icon={IndianRupee} label={t('totalValue')} value={formatMoney(num(c.totalQuotationValue))} tone="emerald" to="/quotations" />
        <StatCard icon={FileEdit} label={t('draft')} value={sc.DRAFT} tone="slate" to="/quotations?status=DRAFT" />
        <StatCard icon={Send} label={t('sent')} value={sc.SENT} tone="blue" to="/quotations?status=SENT" />
        <StatCard icon={CheckCircle2} label={t('accepted')} value={sc.ACCEPTED} tone="emerald" to="/quotations?status=ACCEPTED" />
        <StatCard icon={XCircle} label={t('rejected')} value={sc.REJECTED} tone="red" to="/quotations?status=REJECTED" />
        <StatCard icon={AlertTriangle} label={t('expired')} value={sc.EXPIRED} tone="amber" to="/quotations?status=EXPIRED" />
        <StatCard icon={TrendingUp} label="Conversion Rate" value={`${c.conversionRate}%`} sub={`${c.acceptedQuotations} ${t('accepted')}`} tone="violet" to="/quotations?status=ACCEPTED" />
      </div>

      {/* Recent quotations */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white/90 shadow-soft backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex items-center justify-between border-b border-slate-100/80 px-5 py-3.5 dark:border-slate-800">
          <h3 className="flex items-center gap-2.5 font-display text-sm font-semibold tracking-tight text-slate-800 dark:text-slate-100">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-md shadow-blue-500/25">
              <FileText size={14} />
            </span>
            {t('recentQuotations')}
          </h3>
          <Link to="/quotations" className="flex items-center gap-1 text-xs font-semibold text-blue-600 transition-colors hover:text-blue-700 hover:underline dark:text-blue-400 dark:hover:text-blue-300">
            {t('viewAll')} <ArrowRight size={12} />
          </Link>
        </div>
        {data.recentQuotations.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-300 dark:bg-slate-800 dark:text-slate-600">
              <Clock3 size={20} />
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('noQuotationsPeriod')}</p>
            <Link to="/quotations/new" className={buttonVariants({ size: 'sm', className: 'mt-2' })}>
              <Plus size={14} /> {t('newQuotation')}
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400 dark:border-slate-800">
                  <th className="px-5 py-2.5 font-semibold">{t('number')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('client')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('date')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('validUntil')}</th>
                  <th className="px-3 py-2.5 text-right font-semibold">{t('amount')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('status')}</th>
                  <th className="px-5 py-2.5 text-right font-semibold">{t('action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentQuotations.map((q) => (
                  <tr key={q.id} className="transition-colors hover:bg-blue-50/30 dark:hover:bg-slate-800/30">
                    <td className="px-5 py-3">
                      <Link to={`/quotations/${q.id}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-400">{q.number}</Link>
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-3 text-slate-600 dark:text-slate-300">{q.customerName ?? '—'}</td>
                    <td className="px-3 py-3 text-xs text-slate-500">{formatDate(q.date)}</td>
                    <td className="px-3 py-3 text-xs text-slate-500">{q.validUntil ? formatDate(q.validUntil) : '—'}</td>
                    <td className="px-3 py-3 text-right font-medium text-slate-800 dark:text-slate-100">{formatMoney(num(q.grandTotal))}</td>
                    <td className="px-3 py-3"><StatusBadge status={q.status} /></td>
                    <td className="px-5 py-3 text-right">
                      <Link to={`/quotations/${q.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">
                        {t('open')} <ArrowUpRight size={12} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent activity */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white/90 shadow-soft backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex items-center justify-between border-b border-slate-100/80 px-5 py-3.5 dark:border-slate-800">
          <h3 className="flex items-center gap-2.5 font-display text-sm font-semibold tracking-tight text-slate-800 dark:text-slate-100">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-md shadow-violet-500/25">
              <Activity size={14} />
            </span>
            {t('recentActivity')}
          </h3>
        </div>
        <div className="divide-y divide-slate-100/80 dark:divide-slate-800">
          {data.recentActivities.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-300 dark:bg-slate-800 dark:text-slate-600">
                <Clock3 size={20} />
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400">{t('noActivityYet')}</p>
            </div>
          ) : (
            data.recentActivities.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-blue-50/30 dark:hover:bg-slate-800/30">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-600 ring-1 ring-inset ring-blue-600/15 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-400/20">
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
    </div>
  );
}
