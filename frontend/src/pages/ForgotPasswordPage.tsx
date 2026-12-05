import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Mail, KeyRound } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Input, Label, FieldError } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import AuthLayout from '@/components/auth/AuthLayout';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await api.post<{ sent: boolean; devResetToken?: string }>('/auth/forgot-password', { email });
      setSent(true);
      setDevToken(res.devResetToken ?? null);
    } catch (err) {
      setError((err as ApiError).message ?? 'Could not send reset link');
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your account email and we'll send a reset link."
      footer={<>Remembered it? <Link to="/login" className="font-medium text-blue-600 hover:underline dark:text-blue-400">Sign in</Link></>}
    >
      {sent ? (
        <div className="space-y-4 text-sm">
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
            If an account exists for {email}, a reset link is on its way.
          </p>
          {devToken && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
              <p className="font-semibold">Development mode</p>
              <p className="mt-1">Reset token:</p>
              <code className="mt-1 block break-all rounded bg-white/70 px-2 py-1 text-[11px] dark:bg-slate-900/60">{devToken}</code>
              <Link to={`/reset-password?token=${encodeURIComponent(devToken)}`} className="mt-2 inline-block font-medium text-blue-700 hover:underline dark:text-blue-300">
                Open reset page →
              </Link>
            </div>
          )}
          <Button variant="outline" className="w-full" onClick={() => setSent(false)}>Use a different email</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label>Email</Label>
            <div className="relative">
              <Mail size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input type="email" className="pl-10" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@business.com" required />
            </div>
          </div>
          <FieldError message={error ?? undefined} />
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
            {pending ? 'Sending…' : 'Send reset link'}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
