import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useToasts, type ToastVariant } from '@/store/toasts';
import { cn } from '@/lib/utils';

const styles: Record<ToastVariant, { icon: typeof Info; className: string }> = {
  success: { icon: CheckCircle2, className: 'border-emerald-300 dark:border-emerald-700' },
  error: { icon: AlertCircle, className: 'border-red-300 dark:border-red-700' },
  warning: { icon: TriangleAlert, className: 'border-amber-300 dark:border-amber-700' },
  info: { icon: Info, className: 'border-sky-300 dark:border-sky-700' },
};

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-80 flex-col gap-2">
      {toasts.map((t) => {
        const { icon: Icon, className } = styles[t.variant];
        return (
          <div
            key={t.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-start gap-2 rounded-lg border-l-4 bg-white p-3 shadow-lg dark:bg-slate-800',
              className,
            )}
          >
            <Icon size={16} className={cn('mt-0.5 shrink-0', {
              'text-emerald-600 dark:text-emerald-400': t.variant === 'success',
              'text-red-600 dark:text-red-400': t.variant === 'error',
              'text-amber-600 dark:text-amber-400': t.variant === 'warning',
              'text-sky-600 dark:text-sky-400': t.variant === 'info',
            })} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{t.title}</p>
              {t.description && <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">{t.description}</p>}
            </div>
            <button aria-label="Dismiss notification" onClick={() => dismiss(t.id)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
