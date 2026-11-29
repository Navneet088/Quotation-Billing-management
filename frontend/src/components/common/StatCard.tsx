import { ReactNode } from 'react';

interface Props { label: string; value: ReactNode; hint?: string; tone?: 'default' | 'warn' }

export default function StatCard({ label, value, hint, tone = 'default' }: Props) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${tone === 'warn' ? 'text-red-600' : ''}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}
