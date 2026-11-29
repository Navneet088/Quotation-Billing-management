import { ColumnDef } from '@tanstack/react-table';
import PageHeader from '@/components/common/PageHeader';
import StatCard from '@/components/common/StatCard';
import DataTable from '@/components/common/DataTable';
import DashboardCharts from '@/components/dashboard/DashboardCharts';
import { useDashboard } from '@/hooks/useDashboard';
import { formatCurrency, formatDateTime } from '@/utils/format';
import type { DashboardData } from '@/types';

type Activity = DashboardData['recentActivity'][number];

const columns: ColumnDef<Activity>[] = [
  { header: 'When', accessorKey: 'createdAt', cell: (c) => formatDateTime(c.getValue<string>()) },
  { header: 'Action', accessorKey: 'action' },
  { header: 'Item', accessorKey: 'entity' },
  { header: 'Details', accessorKey: 'summary', cell: (c) => c.getValue<string | null>() ?? '—' },
];

export default function DashboardPage() {
  const { data, isLoading, error, refetch } = useDashboard();

  if (isLoading) return <p className="text-slate-500">Loading dashboard…</p>;
  if (error || !data) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Couldn’t load the dashboard: {(error as Error | null)?.message ?? 'unknown error'}.{' '}
        <button className="underline" onClick={() => refetch()}>Retry</button>
      </div>
    );
  }

  const t = data.totals;
  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Live figures from your database." />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Today's quotations" value={t.quotationsToday} />
        <StatCard label="Today's invoices" value={t.invoicesToday} />
        <StatCard label="Total sales" value={formatCurrency(t.totalSales)} />
        <StatCard label="Total purchases" value={formatCurrency(t.totalPurchases)} />
        <StatCard label="Pending payments" value={formatCurrency(t.pendingPayments.amount)} hint={`${t.pendingPayments.count} invoice(s)`} />
        <StatCard label="Overdue" value={formatCurrency(t.overdue.amount)} hint={`${t.overdue.count} invoice(s)`} tone={t.overdue.count > 0 ? 'warn' : 'default'} />
        <StatCard label="Customers" value={t.totalCustomers} />
        <StatCard label="Suppliers" value={t.totalSuppliers} />
      </div>

      <div className="mb-6"><StatCard label="Outstanding balance" value={formatCurrency(t.outstandingBalance)} hint="Unpaid balance across all open invoices" /></div>

      <DashboardCharts data={data} />

      <h2 className="mb-3 mt-8 text-lg font-medium">Recent activity</h2>
      <DataTable columns={columns} data={data.recentActivity} emptyMessage="No activity yet. Actions you take will appear here." />
    </div>
  );
}
