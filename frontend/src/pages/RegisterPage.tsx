import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, UserPlus, Mail, Lock, Phone, UserRound } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Input, Label, FieldError } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import AuthLayout from '@/components/auth/AuthLayout';

interface RegisterResponse {
  token: string;
  user: { id: string; fullName: string; email: string; mobile: string };
  verificationRequired: boolean;
  devEmailToken?: string;
  devMobileCode?: string;
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    fullName: '', email: '', mobile: '', password: '', confirmPassword: '',
    termsAccepted: false, language: 'EN',
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<RegisterResponse | null>(null);

  const set = (key: keyof typeof form, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (!form.termsAccepted) {
      setError('Please accept the Terms & Conditions');
      return;
    }
    setPending(true);
    try {
      // Registration also signs the owner in via an httpOnly session cookie.
      const res = await api.post<RegisterResponse>('/auth/register', form);
      setDone(res);
    } catch (err) {
      setError((err as ApiError).message ?? 'Registration failed');
    } finally {
      setPending(false);
    }
  };

  if (done) {
    return (
      <AuthLayout
        title="Account created"
        subtitle="Verify your email and mobile to unlock every feature."
        footer={<Link to="/login" className="font-medium text-blue-600 hover:underline dark:text-blue-400">Back to sign in</Link>}
      >
        <div className="space-y-4 text-sm">
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
            We sent a verification link to <strong>{done.user.email}</strong> and an OTP to <strong>{done.user.mobile}</strong>.
          </p>
          {done.devEmailToken && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
              <p className="font-semibold">Development mode</p>
              <p className="mt-1">Email token (for testing):</p>
              <code className="mt-1 block break-all rounded bg-white/70 px-2 py-1 text-[11px] dark:bg-slate-900/60">{done.devEmailToken}</code>
              {done.devMobileCode && <p className="mt-2">Mobile OTP: <strong>{done.devMobileCode}</strong></p>}
              <Link
                to={`/verify-email?token=${encodeURIComponent(done.devEmailToken)}&email=${encodeURIComponent(done.user.email)}`}
                className="mt-2 inline-block font-medium text-blue-700 hover:underline dark:text-blue-300"
              >
                Verify email now →
              </Link>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Button onClick={() => navigate('/company?onboarding=1')}>Complete business profile</Button>
            <Button variant="outline" onClick={() => navigate('/login')}>Go to sign in</Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="One account, one business — set up your quotation workspace."
      footer={<>Already registered? <Link to="/login" className="font-medium text-blue-600 hover:underline dark:text-blue-400">Sign in</Link></>}
    >
      <form onSubmit={submit} className="space-y-3.5">
        <div>
          <Label>Full Name</Label>
          <div className="relative">
            <UserRound size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-10" value={form.fullName} onChange={(e) => set('fullName', e.target.value)} placeholder="Your full name" required />
          </div>
        </div>
        <div>
          <Label>Email</Label>
          <div className="relative">
            <Mail size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input type="email" className="pl-10" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="you@business.com" required />
          </div>
        </div>
        <div>
          <Label>Mobile</Label>
          <div className="relative">
            <Phone size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-10" value={form.mobile} onChange={(e) => set('mobile', e.target.value)} placeholder="9876543210" required />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Password</Label>
            <div className="relative">
              <Lock size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input type="password" className="pl-10" value={form.password} onChange={(e) => set('password', e.target.value)} placeholder="Min 8 characters" required />
            </div>
          </div>
          <div>
            <Label>Confirm Password</Label>
            <Input type="password" value={form.confirmPassword} onChange={(e) => set('confirmPassword', e.target.value)} placeholder="Repeat password" required />
          </div>
        </div>
        <div>
          <Label>Preferred language</Label>
          <select
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            value={form.language}
            onChange={(e) => set('language', e.target.value)}
          >
            <option value="EN">English</option>
            <option value="HI">हिन्दी (Hindi)</option>
          </select>
        </div>
        <label className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-blue-600" checked={form.termsAccepted} onChange={(e) => set('termsAccepted', e.target.checked)} />
          I agree to the Terms &amp; Conditions and Privacy Policy.
        </label>
        <FieldError message={error ?? undefined} />
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
          {pending ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  );
}
