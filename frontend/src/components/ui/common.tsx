import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn, formatMoney } from '@/lib/utils';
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

const STATUS_STYLES = {
  default: {
    pill: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/25',
    dot: 'bg-blue-500',
  },
  secondary: {
    pill: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-500/15 dark:bg-slate-700/60 dark:text-slate-200 dark:ring-slate-400/20',
    dot: 'bg-slate-400',
  },
  success: {
    pill: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25',
    dot: 'bg-emerald-500',
  },
  warning: {
    pill: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25',
    dot: 'bg-amber-500',
  },
  danger: {
    pill: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/25',
    dot: 'bg-red-500',
  },
  info: {
    pill: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/25',
    dot: 'bg-sky-500',
  },
  outline: {
    pill: 'border border-slate-300 text-slate-700 dark:border-slate-600 dark:text-slate-200',
    dot: 'bg-slate-400',
  },
} as const;

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const label = status.replace(/_/g, ' ').toLowerCase();
  const variant = DOC_STATUS_VARIANTS[status] ?? 'secondary';
  const style = STATUS_STYLES[variant];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize tracking-wide',
        style.pill,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} />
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
        'flex flex-col items-center justify-center rounded-2xl border border-red-200 bg-red-50/80 px-6 py-10 text-center shadow-soft backdrop-blur-sm dark:border-red-900/60 dark:bg-red-900/15',
        className,
      )}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500 to-rose-600 text-white shadow-lg shadow-red-500/30">
        <AlertTriangle size={22} />
      </div>
      <p className="font-display text-sm font-semibold text-red-800 dark:text-red-200">{title}</p>
      {message && <p className="mt-1 max-w-md text-xs leading-relaxed text-red-600 dark:text-red-300/80">{message}</p>}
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

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="mt-1 h-8 w-1.5 shrink-0 rounded-full bg-gradient-to-b from-blue-500 via-indigo-500 to-violet-600" />
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
          {description && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Tiny inline area chart used inside KPI cards. No chart library needed. */
export function Sparkline({ values, className, tone = 'emerald' }: { values: number[]; className?: string; tone?: 'emerald' | 'blue' | 'violet' }) {
  const usable = values.filter((value) => Number.isFinite(value));
  if (usable.length < 2) return null;
  const width = 96;
  const height = 28;
  const max = Math.max(...usable);
  const min = Math.min(...usable);
  const span = max - min || 1;
  const points = usable.map((value, index) => {
    const x = (index / (usable.length - 1)) * width;
    const y = height - ((value - min) / span) * (height - 4) - 2;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const stroke = tone === 'blue' ? '#3b82f6' : tone === 'violet' ? '#8b5cf6' : '#10b981';
  const fill = tone === 'blue' ? '#3b82f6' : tone === 'violet' ? '#8b5cf6' : '#10b981';
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cn('h-7 w-24 overflow-visible', className)}
      role="img"
      aria-label="Trend"
      preserveAspectRatio="none"
    >
      <polygon points={`0,${height} ${points.join(' ')} ${width},${height}`} fill={fill} opacity="0.1" />
      <polyline points={points.join(' ')} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * Counts a number up on mount. Respects prefers-reduced-motion and renders the
 * final value immediately for screen readers.
 */
export function AnimatedMoney({ value, className }: { value: number; className?: string }) {
  const [display, setDisplay] = useState(() => {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? value : 0;
    } catch {
      return value;
    }
  });
  const frame = useRef<number | null>(null);

  useEffect(() => {
    let reduced = false;
    try {
      reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch { /* media query unavailable */ }
    if (reduced) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    const duration = 650;
    const from = 0;
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (value - from) * eased);
      if (progress < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [value]);

  return <span className={className}>{formatMoney(display)}</span>;
}

export function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  tone = 'blue',
  to,
  trend,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'blue' | 'emerald' | 'amber' | 'red' | 'violet' | 'slate';
  /** Optional destination — renders the card as a link to a filtered list. */
  to?: string;
  /** Optional monthly series rendered as a mini trend line. */
  trend?: number[];
}) {
  const tones: Record<string, { tile: string; glow: string }> = {
    blue: { tile: 'from-blue-500 to-indigo-600 shadow-blue-500/30', glow: 'bg-blue-500' },
    emerald: { tile: 'from-emerald-500 to-teal-600 shadow-emerald-500/30', glow: 'bg-emerald-500' },
    amber: { tile: 'from-amber-400 to-orange-500 shadow-amber-500/30', glow: 'bg-amber-500' },
    red: { tile: 'from-rose-500 to-red-600 shadow-rose-500/30', glow: 'bg-rose-500' },
    violet: { tile: 'from-violet-500 to-purple-600 shadow-violet-500/30', glow: 'bg-violet-500' },
    slate: { tile: 'from-slate-400 to-slate-600 shadow-slate-500/30', glow: 'bg-slate-500' },
  };
  const t = tones[tone];
  const body = (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-soft backdrop-blur-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift dark:border-slate-800 dark:bg-slate-900/80">
      <div className={cn('pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full opacity-10 blur-2xl transition-opacity duration-300 group-hover:opacity-25', t.glow)} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">{label}</p>
          <p className="mt-1.5 truncate font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{value}</p>
          {sub && <p className="mt-0.5 truncate text-[11px] font-medium text-slate-400 dark:text-slate-500">{sub}</p>}
          {trend && trend.length > 1 && (
            <Sparkline
              values={trend}
              className="mt-2"
              tone={tone === 'emerald' ? 'emerald' : tone === 'violet' ? 'violet' : 'blue'}
            />
          )}
        </div>
        <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg', t.tile)}>
          <Icon size={20} />
        </div>
      </div>
    </div>
  );
  if (!to) return body;
  return (
    <Link to={to} title={`Open ${label.toLowerCase()}`} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-2 rounded-2xl">
      {body}
    </Link>
  );
}
