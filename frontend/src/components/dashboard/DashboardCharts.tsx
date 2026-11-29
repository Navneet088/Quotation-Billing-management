import { ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompact, formatCurrency, formatMonthKey } from '@/utils/format';
import type { DashboardData } from '@/types';

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
      <h3 className="mb-3 text-sm font-medium">{title}</h3>
      <div className="h-64">{children}</div>
    </div>
  );
}

const hasData = (xs: number[]) => xs.some((x) => x > 0);
const NoData = () => <div className="flex h-full items-center justify-center text-sm text-slate-400">No data yet</div>;
const money = (v: number) => formatCurrency(v);

export default function DashboardCharts({ data }: { data: DashboardData }) {
  const { months, sales, purchases, collections } = data.monthly;
  const rows = months.map((m, i) => ({ month: formatMonthKey(m), sales: sales[i], purchases: purchases[i], collections: collections[i] }));
  const statuses = Object.entries(data.quotationConversion.byStatus).map(([name, value]) => ({ name, value }));
  const PIE_COLORS: Record<string, string> = { DRAFT: '#94a3b8', SENT: '#3b82f6', ACCEPTED: '#10b981', REJECTED: '#ef4444', EXPIRED: '#f59e0b', CONVERTED: '#8b5cf6' };

  const axes = (
    <>
      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} />
      <XAxis dataKey="month" fontSize={12} />
      <YAxis fontSize={12} tickFormatter={formatCompact} width={48} />
      <Tooltip formatter={(v: number) => money(v)} />
      <Legend />
    </>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard title="Monthly revenue (last 12 months)">
        {hasData(sales) ? (
          <ResponsiveContainer><LineChart data={rows}>{axes}<Line type="monotone" dataKey="sales" name="Revenue" stroke="#2563eb" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
        ) : <NoData />}
      </ChartCard>

      <ChartCard title="Sales vs purchases">
        {hasData(sales) || hasData(purchases) ? (
          <ResponsiveContainer><BarChart data={rows}>{axes}<Bar dataKey="sales" name="Sales" fill="#2563eb" /><Bar dataKey="purchases" name="Purchases" fill="#f59e0b" /></BarChart></ResponsiveContainer>
        ) : <NoData />}
      </ChartCard>

      <ChartCard title="Payment collection">
        {hasData(collections) ? (
          <ResponsiveContainer><BarChart data={rows}>{axes}<Bar dataKey="collections" name="Collected" fill="#10b981" /></BarChart></ResponsiveContainer>
        ) : <NoData />}
      </ChartCard>

      <ChartCard title={`Quotation status${data.quotationConversion.rate !== null ? ` · ${data.quotationConversion.rate}% converted` : ''}`}>
        {statuses.length ? (
          <ResponsiveContainer>
            <PieChart>
              <Pie data={statuses} dataKey="value" nameKey="name" outerRadius={90} label={(e) => `${e.name} (${e.value})`}>
                {statuses.map((s) => <Cell key={s.name} fill={PIE_COLORS[s.name] ?? '#94a3b8'} />)}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        ) : <NoData />}
      </ChartCard>
    </div>
  );
}
