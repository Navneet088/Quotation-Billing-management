import { Link } from 'react-router-dom';
import { FileSignature, Sparkles } from 'lucide-react';

/** Consistent centered card used by registration, verification and reset screens. */
export default function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-5 py-10 dark:bg-slate-950">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-violet-500/20 blur-3xl" />

      <div className="relative z-10 w-full max-w-md animate-fade-up">
        <Link to="/login" className="mb-6 flex items-center justify-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25 ring-1 ring-white/20">
            <FileSignature size={20} />
          </span>
          <span>
            <span className="flex items-center gap-1.5 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              QuoteBill <Sparkles size={12} className="text-amber-400" />
            </span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Quotation Studio</span>
          </span>
        </Link>

        <div className="rounded-3xl border border-white/70 bg-white/85 p-6 shadow-xl shadow-slate-900/[0.06] backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/70 dark:shadow-black/30 sm:p-7">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>

        {footer && <div className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">{footer}</div>}
      </div>
    </div>
  );
}
