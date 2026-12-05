import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, Lock, KeyRound } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Input, Label, FieldError } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import AuthLayout from '@/components/auth/AuthLayout';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setPending(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      navigate('/login?reset=1', { replace: true });
    } catch (err) {
      setError((err as ApiError).message ?? 'Could not reset password');
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Enter the reset token and pick a strong new password."
      footer={<Link to="/login" className="font-medium text-blue-600 hover:underline dark:text-blue-400">Back to sign in</Link>}
    >
      <form onSubmit={submit} className="space-y-3.5">
        <div>
          <Label>Reset token</Label>
          <Input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste the token from your email" required />
        </div>
        <div>
          <Label>New password</Label>
          <div className="relative">
            <Lock size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input type="password" className="pl-10" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Min 8 characters" required />
          </div>
        </div>
        <div>
          <Label>Confirm new password</Label>
          <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat password" required />
        </div>
        <FieldError message={error ?? undefined} />
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
          {pending ? 'Updating…' : 'Update password'}
        </Button>
      </form>
    </AuthLayout>
  );
}
