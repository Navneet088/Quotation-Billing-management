import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Building2, Loader2 } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Input, Label } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useQueryClient } from '@tanstack/react-query';

interface LoginResponse {
  token: string | null;
  authEnabled: boolean;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      if (!res.authEnabled || !res.token) {
        setError('Authentication is not enabled on the server. Enable it in backend/.env (AUTH_ENABLED=true) and set the owner credentials.');
        return;
      }
      localStorage.setItem('auth_token', res.token);
      qc.invalidateQueries();
      navigate(from, { replace: true });
    } catch (err) {
      setError((err as ApiError).message ?? 'Login failed');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-900">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow">
            <Building2 size={22} />
          </div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-50">Quotation & Billing</h1>
          <p className="text-sm text-slate-500">Sign in with the owner account to continue.</p>
        </div>

        <form onSubmit={submit} className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div>
            <Label>Email</Label>
            <Input
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@yourbusiness.com"
              required
            />
          </div>
          <div>
            <Label>Password</Label>
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </div>
          {error && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>
          )}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? <Loader2 size={15} className="animate-spin" /> : null}
            {pending ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </div>
    </div>
  );
}
