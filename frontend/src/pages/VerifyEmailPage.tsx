import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BadgeCheck, Loader2, MailCheck, Phone, RefreshCw } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Input, Label, FieldError } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import AuthLayout from '@/components/auth/AuthLayout';

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [code, setCode] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [mobileVerified, setMobileVerified] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resending, setResending] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (!token || ran.current) return;
    ran.current = true;
    setPending(true);
    api.post<{ verified: boolean }>('/auth/verify-email', { token })
      .then(() => setEmailVerified(true))
      .catch((e) => setError((e as ApiError).message ?? 'Verification failed'))
      .finally(() => setPending(false));
  }, [token]);

  const verifyMobile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setPending(true);
    try {
      await api.post('/auth/verify-mobile', { email, code });
      setMobileVerified(true);
      setMessage('Mobile number verified.');
    } catch (err) {
      setError((err as ApiError).message ?? 'Verification failed');
    } finally {
      setPending(false);
    }
  };

  const resend = async () => {
    setError(null);
    setMessage(null);
    setResending(true);
    try {
      const res = await api.post<{ sent: boolean; devEmailToken?: string; devMobileCode?: string }>('/auth/resend-verification', { email });
      if (res.devEmailToken) {
        setMessage(`Verification email resent. Development token: ${res.devEmailToken}${res.devMobileCode ? ` · OTP: ${res.devMobileCode}` : ''}`);
      } else {
        setMessage('Verification email resent.');
      }
    } catch (err) {
      setError((err as ApiError).message ?? 'Could not resend');
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Verify your account"
      subtitle="Confirm your email link and enter the mobile OTP to finish setup."
      footer={<Link to="/login" className="font-medium text-blue-600 hover:underline dark:text-blue-400">Back to sign in</Link>}
    >
      <div className="space-y-4">
        <div className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${emailVerified ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>
          {pending && !emailVerified ? <Loader2 size={16} className="animate-spin" /> : <MailCheck size={16} />}
          {emailVerified ? 'Email verified' : token ? 'Verifying email…' : 'Open the verification link from your email.'}
        </div>

        <form onSubmit={verifyMobile} className="space-y-3">
          <div>
            <Label>Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@business.com" required />
          </div>
          <div>
            <Label>Mobile OTP</Label>
            <div className="relative">
              <Phone size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input className="pl-10" value={code} onChange={(e) => setCode(e.target.value)} placeholder="6-digit code" required />
            </div>
          </div>
          <FieldError message={error ?? undefined} />
          {message && <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">{message}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" className="flex-1" disabled={pending || mobileVerified}>
              <BadgeCheck size={15} /> {mobileVerified ? 'Mobile verified' : 'Verify mobile'}
            </Button>
            <Button type="button" variant="outline" className="flex-1" onClick={resend} disabled={resending || !email}>
              {resending ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Resend
            </Button>
          </div>
        </form>

        <Button variant="ghost" className="w-full" onClick={() => { window.location.href = '/company?onboarding=1'; }}>
          Continue to business setup →
        </Button>
      </div>
    </AuthLayout>
  );
}
