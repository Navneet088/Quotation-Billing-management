import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';

/** Status → badge variant mapping shared by all document modules. */
const DOC_STATUS_VARIANTS: Record<string, 'default' | 'secondary' | 'success' | 'warning' | 'danger' | 'info' | 'outline'> = {
  DRAFT: 'secondary',
  SENT: 'info',
  ACCEPTED: 'success',
  CONVERTED: 'success',
  REJECTED: 'danger',
  EXPIRED: 'warning',
  UNPAID: 'danger',
  PARTIALLY_PAID: 'warning',
  PAID: 'success',
  OVERDUE: 'danger',
  CANCELLED: 'outline',
  OPEN: 'info',
  CLOSED: 'success',
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const label = status.replace(/_/g, ' ').toLowerCase();
  const variant = DOC_STATUS_VARIANTS[status] ?? 'secondary';
  const variantClass = {
    default: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
    secondary: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
    success: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
    warning: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',
    danger: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    info: 'bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200',
    outline: 'border border-slate-300 text-slate-700 dark:border-slate-600 dark:text-slate-200',
  }[variant];
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize', variantClass, className)}>
      {label}
    </span>
  );
}

/** Friendly failure panel with an optional Retry action — use in query error branches. */
export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retrying,
  className,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-lg border border-red-200 bg-red-50 px-6 py-10 text-center dark:border-red-900/60 dark:bg-red-900/20',
        className,
      )}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-900/50 dark:text-red-300">
        <AlertTriangle size={20} />
      </div>
      <p className="text-sm font-semibold text-red-800 dark:text-red-200">{title}</p>
      {message && <p className="mt-1 max-w-md text-xs text-red-600 dark:text-red-300/80">{message}</p>}
      {onRetry && (
        <button
          onClick={onRetry}
          disabled={retrying}
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'mt-4 border-red-300 text-red-700 hover:bg-red-100 dark:border-red-800 dark:text-red-200 dark:hover:bg-red-900/40')}
        >
          <RefreshCw size={14} className={retrying ? 'animate-spin' : ''} />
          {retrying ? 'Retrying…' : 'Retry'}
        </button>
      )}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-50">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  tone = 'blue',
  to,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'blue' | 'emerald' | 'amber' | 'red' | 'violet' | 'slate';
  /** Optional destination — renders the card as a link to a filtered list. */
  to?: string;
}) {
  const tones: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300',
    red: 'bg-red-50 text-red-600 dark:bg-red-900/40 dark:text-red-300',
    violet: 'bg-violet-50 text-violet-600 dark:bg-violet-900/40 dark:text-violet-300',
    slate: 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300',
  };
  const body = (
    <>
      <div className="flex items-center gap-3">
        <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', tones[tone])}>
          <Icon size={19} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className="truncate text-lg font-semibold text-slate-900 dark:text-slate-50">{value}</p>
          {sub && <p className="truncate text-[11px] text-slate-400 dark:text-slate-500">{sub}</p>}
        </div>
      </div>
    </>
  );
  if (!to) {
    return <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">{body}</div>;
  }
  return (
    <Link
      to={to}
      title={`Open ${label.toLowerCase()}`}
      className="block rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-400 hover:shadow-md dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-500"
    >
      {body}
    </Link>
  );
}
