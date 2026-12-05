import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2, Loader2, Eye, EyeOff, ShieldCheck, Sparkles, FileText, BadgeCheck, Lock, Mail,
} from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Input, Label } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useQueryClient } from '@tanstack/react-query';

interface LoginResponse {
  token: string | null;
  authEnabled: boolean;
  hasBusinessProfile?: boolean;
}

const features = [
  { icon: FileText, text: 'Create polished quotations in minutes' },
  { icon: BadgeCheck, text: 'GST exclusive, inclusive and non-GST support' },
  { icon: Sparkles, text: 'Beautiful PDFs ready to download and share' },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const searchFrom = new URLSearchParams(location.search).get('from');
  const from = (location.state as { from?: string } | null)?.from ?? searchFrom ?? '/';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await api.post<LoginResponse>('/auth/login', { email, password });
      if (!res.token) {
        setError('Sign-in did not return a session. Check that AUTH_ENABLED=true and the owner credentials are configured.');
        return;
      }
      localStorage.setItem('auth_token', res.token);
      qc.invalidateQueries();
      if (res.hasBusinessProfile === false) {
        navigate('/company?onboarding=1', { replace: true });
      } else {
        navigate(from, { replace: true });
      }
    } catch (err) {
      setError((err as ApiError).message ?? 'Login failed');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="relative flex min-h-screen overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Ambient background */}
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-violet-500/20 blur-3xl" />

      <div className="relative z-10 grid w-full lg:grid-cols-[1.05fr_0.95fr]">
        {/* Brand panel */}
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-950 p-10 text-white lg:flex xl:p-14">
          <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.12]" />
          <div className="pointer-events-none absolute -left-20 top-1/3 h-72 w-72 rounded-full bg-blue-500/25 blur-3xl" />
          <div className="pointer-events-none absolute -right-16 bottom-10 h-72 w-72 rounded-full bg-fuchsia-500/20 blur-3xl" />

          <div className="relative">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 font-display text-lg font-extrabold text-white shadow-lg shadow-indigo-900/50 ring-1 ring-white/20">
                Q
              </div>
              <div>
                <p className="font-display text-lg font-bold tracking-tight">QuoteBill</p>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Quotation &amp; Billing</p>
              </div>
            </div>

            <div className="mt-16 max-w-lg">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-200 backdrop-blur">
                <Sparkles size={12} className="text-amber-300" /> Your business, beautifully organised
              </span>
              <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.08] tracking-tight xl:text-5xl">
                Quotations that{' '}
                <span className="bg-gradient-to-r from-sky-300 via-indigo-300 to-fuchsia-300 bg-clip-text text-transparent">
                  win clients.
                </span>
              </h1>
              <p className="mt-5 text-sm leading-relaxed text-slate-300">
                Build GST-ready quotes, generate polished PDFs and track every deal — all from one calm workspace.
              </p>

              <ul className="mt-9 space-y-3.5">
                {features.map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-center gap-3 text-sm text-slate-200">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/10 text-sky-300 backdrop-blur">
                      <Icon size={16} />
                    </span>
                    {text}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="relative mt-12 grid grid-cols-3 gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur">
            {[
              { label: 'GST ready', value: 'CGST · SGST · IGST' },
              { label: 'PDF', value: 'Download in seconds' },
              { label: 'Language', value: 'English + हिंदी' },
            ].map((s) => (
              <div key={s.label}>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{s.label}</p>
                <p className="mt-1 text-xs font-semibold text-slate-100">{s.value}</p>
              </div>
            ))}
          </div>
        </aside>

        {/* Form panel */}
        <main className="flex items-center justify-center px-5 py-10 sm:px-10">
          <div className="w-full max-w-md animate-fade-up">
            <div className="mb-8 flex items-center gap-3 lg:hidden">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
                <Building2 size={20} />
              </div>
              <div>
                <p className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">QuoteBill</p>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Quotation &amp; Billing</p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
              <ShieldCheck size={13} /> Secure owner access
            </span>
            <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Welcome back</h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Sign in to continue to your workspace.</p>

            <form
              onSubmit={submit}
              className="mt-7 space-y-4 rounded-3xl border border-white/70 bg-white/80 p-6 shadow-xl shadow-slate-900/[0.06] backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/70 dark:shadow-black/30 sm:p-7"
            >
              <div>
                <Label>Email</Label>
                <div className="relative">
                  <Mail size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    type="email"
                    autoComplete="email"
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@yourbusiness.com"
                    className="pl-10"
                    required
                  />
                </div>
              </div>
              <div>
                <Label>Password</Label>
                <div className="relative">
                  <Lock size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="pl-10 pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {error && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                  {error}
                </p>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={pending}>
                {pending ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                {pending ? 'Signing in…' : 'Sign in securely'}
              </Button>
            </form>

            <div className="mt-4 flex items-center justify-between text-xs">
              <Link to="/forgot-password" className="font-medium text-blue-600 hover:underline dark:text-blue-400">Forgot password?</Link>
              <Link to="/register" className="font-medium text-blue-600 hover:underline dark:text-blue-400">Create an account</Link>
            </div>

            <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
              Protected by encrypted sessions. Contact your administrator if you need access.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
