import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Loader2 } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { useUi } from '@/store/ui';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Label } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/common';
import { toast } from '@/store/toasts';

interface AppSettings {
  id: string;
  currency: string;
  gstEnabled: boolean;
  theme: string;
  decimalPrecision: number;
  invoiceFooter: string | null;
  useFinancialYear: boolean;
  fyStartMonth: number;
  prefixes: Record<string, string> | null;
  autoBackup: boolean;
  backupFrequency: string | null;
  aiKeySet?: boolean;
  aiBaseUrl: string | null;
  aiModel: string | null;
  aiLanguage: string;
}

/** One-click base URL + model pairs for the common OpenAI-compatible providers. */
const AI_PRESETS: { label: string; baseUrl: string; model: string }[] = [
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b' },
  { label: 'Ollama (local)', baseUrl: 'http://localhost:11434/v1', model: 'llama3.1' },
];

const DOC_TYPES: { key: string; label: string; fallback: string }[] = [
  { key: 'QUOTATION', label: 'Quotation', fallback: 'QT' },
  { key: 'INVOICE', label: 'Invoice', fallback: 'INV' },
  { key: 'PROFORMA', label: 'Proforma Invoice', fallback: 'PI' },
  { key: 'PURCHASE_ORDER', label: 'Purchase Order', fallback: 'PO' },
  { key: 'DELIVERY_NOTE', label: 'Delivery Note', fallback: 'DN' },
  { key: 'RECEIPT', label: 'Payment Receipt', fallback: 'RC' },
  { key: 'CREDIT_NOTE', label: 'Credit Note', fallback: 'CN' },
  { key: 'DEBIT_NOTE', label: 'Debit Note', fallback: 'DBN' },
];

export default function SettingsPage() {
  const qc = useQueryClient();
  const { data: settings, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<AppSettings>('/settings'),
  });
  const { data: ownerProfile } = useQuery({
    queryKey: ['owner', 'profile'],
    queryFn: () => api.get<{ email: string }>('/owner/profile'),
  });
  const ownerEmail = ownerProfile?.email ?? '';

  const [form, setForm] = useState<Partial<AppSettings> & { prefixes?: Record<string, string> }>({});
  // The key is write-only: it is never returned by the API.
  const [aiKey, setAiKey] = useState('');
  const [clearAiKey, setClearAiKey] = useState(false);
  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (settings && loadedRef.current !== settings.id) {
      loadedRef.current = settings.id;
      setForm({ ...settings, prefixes: { ...(settings.prefixes ?? {}) } });
    }
  }, [settings]);

  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const save = useMutation({
    mutationFn: () =>
      api.put<AppSettings>('/settings', {
        currency: form.currency,
        gstEnabled: form.gstEnabled,
        decimalPrecision: Number(form.decimalPrecision ?? 2),
        invoiceFooter: form.invoiceFooter || null,
        useFinancialYear: form.useFinancialYear,
        fyStartMonth: Number(form.fyStartMonth ?? 4),
        prefixes: form.prefixes,
        autoBackup: form.autoBackup,
        backupFrequency: form.backupFrequency || null,
        aiBaseUrl: form.aiBaseUrl?.trim() || null,
        aiModel: form.aiModel?.trim() || null,
        aiLanguage: form.aiLanguage ?? 'EN',
        ...(clearAiKey ? { aiApiKey: null } : aiKey.trim() ? { aiApiKey: aiKey.trim() } : {}),
      }),
    onSuccess: (saved) => {
      toast.success('Settings saved');
      loadedRef.current = null;
      setForm({ ...saved, prefixes: { ...(saved.prefixes ?? {}) } });
      setAiKey('');
      setClearAiKey(false);
      qc.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (e) => toast.error('Could not save settings', (e as ApiError).message),
  });

  const testAi = useMutation({
    mutationFn: () => api.post<{ ok: boolean; model: string; latencyMs: number; message: string }>('/ai/test'),
    onSuccess: (r) => {
      if (r.ok) toast.success('AI connection OK', r.message);
      else toast.error('AI connection failed', r.message);
    },
    onError: (e) => toast.error('AI connection failed', (e as ApiError).message),
  });

  if (isLoading || !settings || !form.id) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Loader2 className="animate-spin" /> Loading settings…
      </div>
    );
  }

  const theme = useUi.getState().theme;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Settings" description="Numbering, tax and backup preferences — stored in PostgreSQL." />

      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
        <h2 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">Document numbering</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-2.5 dark:border-slate-600">
            <span className="text-sm">Use financial-year numbering</span>
            <input
              type="checkbox"
              checked={!!form.useFinancialYear}
              onChange={(e) => set('useFinancialYear', e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
          </label>
          <div>
            <Label>FY start month</Label>
            <Select value={String(form.fyStartMonth ?? 4)} onChange={(e) => set('fyStartMonth', Number(e.target.value))} disabled={!form.useFinancialYear}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>{new Date(2000, i, 1).toLocaleString('en-IN', { month: 'long' })}</option>
              ))}
            </Select>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          {form.useFinancialYear
            ? 'Numbers restart every financial year, e.g. QT/2026-27/00001.'
            : 'Numbers run continuously, e.g. QT-00001.'}
        </p>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {DOC_TYPES.map(({ key, label, fallback }) => (
            <div key={key} className="flex items-center gap-2">
              <Label className="w-36 shrink-0 text-xs">{label}</Label>
              <Input
                value={form.prefixes?.[key] ?? ''}
                placeholder={fallback}
                onChange={(e) =>
                  setForm((f) => ({ ...f, prefixes: { ...(f.prefixes ?? {}), [key]: e.target.value.toUpperCase() } }))
                }
              />
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">Prefix changes apply to the next document issued.</p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
        <h2 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">Tax & currency</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Currency code</Label>
            <Input value={form.currency ?? 'INR'} onChange={(e) => set('currency', e.target.value.toUpperCase())} />
          </div>
          <div>
            <Label>Decimal places</Label>
            <Select value={String(form.decimalPrecision ?? 2)} onChange={(e) => set('decimalPrecision', Number(e.target.value))}>
              {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          </div>
          <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-2.5 dark:border-slate-600">
            <span className="text-sm">Enable GST on documents</span>
            <input
              type="checkbox"
              checked={form.gstEnabled !== false}
              onChange={(e) => set('gstEnabled', e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
          </label>
        </div>
        <div className="mt-3">
          <Label>Invoice footer note</Label>
          <Textarea
            rows={3}
            placeholder="Appears at the bottom of every invoice PDF…"
            value={form.invoiceFooter ?? ''}
            onChange={(e) => set('invoiceFooter', e.target.value)}
          />
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
        <h2 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">Backups</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-2.5 dark:border-slate-600">
            <span className="text-sm">Auto-backup reminder</span>
            <input
              type="checkbox"
              checked={!!form.autoBackup}
              onChange={(e) => set('autoBackup', e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
          </label>
          <div>
            <Label>Frequency</Label>
            <Select value={form.backupFrequency ?? 'WEEKLY'} onChange={(e) => set('backupFrequency', e.target.value)} disabled={!form.autoBackup}>
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
            </Select>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-400">Reminders appear on the dashboard when the last backup is older than the chosen frequency.</p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">AI assistant</h2>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
              clearAiKey
                ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-200'
                : form.aiKeySet
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-200'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
            }`}
          >
            {clearAiKey ? 'Key will be removed on save' : form.aiKeySet ? 'Key saved' : 'Using smart templates'}
          </span>
        </div>
        <p className="mb-3 text-xs text-slate-400">
          Powers dashboard payment reminder drafts and the plain-language summary on Reports. Both keep working with
          built-in templates when no key is configured — nothing becomes a dead button.
        </p>

        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Quick fill:</span>
          {AI_PRESETS.map((preset) => (
            <Button
              key={preset.label}
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              title={`${preset.baseUrl} · ${preset.model}`}
              onClick={() => setForm((f) => ({ ...f, aiBaseUrl: preset.baseUrl, aiModel: preset.model }))}
            >
              {preset.label}
            </Button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label>API key</Label>
            <Input
              type="password"
              autoComplete="off"
              placeholder={form.aiKeySet ? 'Saved — leave blank to keep the current key' : 'sk-… (OpenAI, Groq, OpenRouter…)'}
              value={aiKey}
              onChange={(e) => { setAiKey(e.target.value); setClearAiKey(false); }}
              disabled={clearAiKey}
            />
          </div>
          <div>
            <Label>Base URL (OpenAI-compatible)</Label>
            <Input
              placeholder="https://api.openai.com/v1"
              value={form.aiBaseUrl ?? ''}
              onChange={(e) => set('aiBaseUrl', e.target.value)}
            />
          </div>
          <div>
            <Label>Model</Label>
            <Input
              placeholder="gpt-4o-mini"
              value={form.aiModel ?? ''}
              onChange={(e) => set('aiModel', e.target.value)}
            />
          </div>
          <div>
            <Label>Default language</Label>
            <Select value={form.aiLanguage ?? 'EN'} onChange={(e) => set('aiLanguage', e.target.value)}>
              <option value="EN">English</option>
              <option value="HINGLISH">Hinglish</option>
            </Select>
          </div>
          <div className="flex items-end gap-2">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => testAi.mutate()}
              disabled={testAi.isPending || clearAiKey || !form.aiKeySet || Boolean(aiKey.trim())}
              title={aiKey.trim() ? 'Save the key first, then test' : undefined}
            >
              {testAi.isPending ? <Loader2 size={14} className="animate-spin" /> : null}
              {testAi.isPending ? 'Testing…' : 'Test connection'}
            </Button>
            {form.aiKeySet && (
              <Button
                variant={clearAiKey ? 'outline' : 'ghost'}
                className="shrink-0 text-red-600"
                onClick={() => { setClearAiKey((v) => !v); setAiKey(''); }}
              >
                {clearAiKey ? 'Undo' : 'Remove key'}
              </Button>
            )}
          </div>
        </div>

        <p className="mt-2 text-[11px] text-slate-400">
          Groq: base URL <code>https://api.groq.com/openai/v1</code> (the <code>/openai</code> part matters) with model{' '}
          <code>openai/gpt-oss-120b</code> or <code>openai/gpt-oss-20b</code>. Keys start with <code>gsk_</code>.
        </p>

        <p className="mt-3 text-[11px] text-slate-400">
          Only invoice numbers, customer names, amounts, due dates and report totals are sent to the provider — never
          emails, addresses or phone numbers. The key is stored in PostgreSQL and never returned to the browser.
        </p>
      </section>

      <OwnerAccountCard currentEmail={ownerEmail} />

      <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-700 dark:bg-slate-800">
        <p className="text-xs text-slate-400">Appearance is a display preference stored on this device (currently {theme}).</p>
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          <Save size={15} /> {save.isPending ? 'Saving…' : 'Save settings'}
        </Button>
      </div>
    </div>
  );
}

function OwnerAccountCard({ currentEmail }: { currentEmail: string }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');

  const changePassword = useMutation({
    mutationFn: () =>
      api.post<{ changed: boolean }>('/owner/change-password', { currentPassword, newPassword }),
    onSuccess: () => {
      toast.success('Password changed. Use the new password next time you sign in.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    },
    onError: (e) => toast.error('Could not change password', (e as ApiError).message),
  });

  const changeEmail = useMutation({
    mutationFn: () => api.post<{ changed: boolean }>('/owner/change-email', { currentPassword: emailPassword, newEmail }),
    onSuccess: (_r, _v) => {
      toast.success('Login email updated');
      setNewEmail('');
      setEmailPassword('');
    },
    onError: (e) => toast.error('Could not change email', (e as ApiError).message),
  });

  const passwordMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const canSavePassword =
    currentPassword.length > 0 && newPassword.length >= 8 && newPassword === confirmPassword && !changePassword.isPending;

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <h2 className="mb-1 text-sm font-semibold text-slate-700 dark:text-slate-200">Owner account</h2>
      <p className="mb-3 text-xs text-slate-400">
        Change your own login password and email here — stored in PostgreSQL, applied immediately. Current email:{' '}
        <span className="font-medium text-slate-600 dark:text-slate-300">{currentEmail || 'not set'}</span>
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Change password</Label>
          <Input
            type="password"
            placeholder="Current password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <Input
            type="password"
            placeholder="New password (min 8 characters)"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <Input
            type="password"
            placeholder="Repeat new password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          {passwordMismatch && <p className="text-xs text-red-600">Passwords do not match.</p>}
          <Button className="w-full" disabled={!canSavePassword} onClick={() => changePassword.mutate()}>
            {changePassword.isPending ? 'Changing…' : 'Update password'}
          </Button>
        </div>

        <div className="space-y-2">
          <Label>Change login email</Label>
          <Input
            type="email"
            placeholder="New email address"
            autoComplete="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
          />
          <Input
            type="password"
            placeholder="Confirm with current password"
            autoComplete="current-password"
            value={emailPassword}
            onChange={(e) => setEmailPassword(e.target.value)}
          />
          <Button
            className="w-full"
            disabled={!newEmail || emailPassword.length === 0 || changeEmail.isPending}
            onClick={() => changeEmail.mutate()}
          >
            {changeEmail.isPending ? 'Updating…' : 'Update email'}
          </Button>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-400">
        Tip: pick something you'll remember — there is no "forgot password" email, by design. If you ever lose it, the
        password can be regenerated on the server (see the deployment guide).
      </p>
    </section>
  );
}
