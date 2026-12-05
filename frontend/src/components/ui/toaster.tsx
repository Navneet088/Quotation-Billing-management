import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useToasts, type ToastVariant } from '@/store/toasts';
import { cn } from '@/lib/utils';

const styles: Record<ToastVariant, { icon: typeof Info; chip: string; bar: string }> = {
  success: {
    icon: CheckCircle2,
    chip: 'bg-gradient-to-br from-emerald-500 to-teal-600 shadow-emerald-500/30',
    bar: 'from-emerald-500 to-teal-500',
  },
  error: {
    icon: AlertCircle,
    chip: 'bg-gradient-to-br from-red-500 to-rose-600 shadow-red-500/30',
    bar: 'from-red-500 to-rose-500',
  },
  warning: {
    icon: TriangleAlert,
    chip: 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-amber-500/30',
    bar: 'from-amber-400 to-orange-500',
  },
  info: {
    icon: Info,
    chip: 'bg-gradient-to-br from-sky-500 to-blue-600 shadow-sky-500/30',
    bar: 'from-sky-500 to-blue-500',
  },
};

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-2.5">
      {toasts.map((t) => {
        const { icon: Icon, chip, bar } = styles[t.variant];
        return (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto relative flex animate-fade-up items-start gap-3 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 p-3.5 pr-9 shadow-xl shadow-slate-900/10 backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/95 dark:shadow-black/40"
          >
            <span className={cn('absolute inset-y-0 left-0 w-1 bg-gradient-to-b', bar)} />
            <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white shadow-lg', chip)}>
              <Icon size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t.title}</p>
              {t.description && <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500 dark:text-slate-400">{t.description}</p>}
            </div>
            <button
              aria-label="Dismiss notification"
              onClick={() => dismiss(t.id)}
              className="absolute right-2.5 top-2.5 rounded-full p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
