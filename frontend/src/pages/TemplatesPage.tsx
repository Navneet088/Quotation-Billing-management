import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Palette, Plus, Pencil, Star, Archive, Check, Layers, Sparkles, ArrowRight, Loader2,
} from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { PageHeader } from '@/components/ui/common';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/store/toasts';
import { cn } from '@/lib/utils';

type BaseTemplate = 'classic' | 'modern' | 'minimal';
type LogoPosition = 'left' | 'center' | 'right';

interface Template {
  id: string;
  name: string;
  description: string | null;
  baseTemplate: BaseTemplate;
  brandColor: string;
  logoPosition: LogoPosition;
  showGst: boolean;
  showBank: boolean;
  showSignature: boolean;
  showStamp: boolean;
  showDescriptions: boolean;
  showQr: boolean;
  showWatermark: boolean;
  watermarkText: string | null;
  footerText: string | null;
  isDefault: boolean;
  isActive: boolean;
}

interface CompanyDefaults {
  defaultTemplate?: string | null;
  defaultPdfLanguage?: string | null;
  defaultTaxMode?: string | null;
}

interface Draft {
  id?: string;
  name: string;
  description: string;
  baseTemplate: BaseTemplate;
  brandColor: string;
  logoPosition: LogoPosition;
  showGst: boolean;
  showBank: boolean;
  showSignature: boolean;
  showStamp: boolean;
  showDescriptions: boolean;
  showQr: boolean;
  showWatermark: boolean;
  watermarkText: string;
  footerText: string;
}

const BUILT_INS: { key: BaseTemplate; name: string; blurb: string; accent: string }[] = [
  { key: 'classic', name: 'Classic', blurb: 'Timeless ruled layout with a strong letterhead — best for formal B2B quotes.', accent: 'from-slate-600 to-slate-800' },
  { key: 'modern', name: 'Modern', blurb: 'Colour band, bold totals card and roomy spacing for a premium feel.', accent: 'from-blue-500 to-indigo-600' },
  { key: 'minimal', name: 'Minimal', blurb: 'Quiet typography and thin rules — ideal for services and consultants.', accent: 'from-emerald-500 to-teal-600' },
];

function emptyDraft(): Draft {
  return {
    name: '',
    description: '',
    baseTemplate: 'classic',
    brandColor: '#2163D9',
    logoPosition: 'left',
    showGst: true,
    showBank: true,
    showSignature: true,
    showStamp: true,
    showDescriptions: true,
    showQr: true,
    showWatermark: false,
    watermarkText: '',
    footerText: '',
  };
}

function toDraft(t: Template): Draft {
  return {
    id: t.id,
    name: t.name,
    description: t.description ?? '',
    baseTemplate: t.baseTemplate,
    brandColor: t.brandColor,
    logoPosition: t.logoPosition,
    showGst: t.showGst,
    showBank: t.showBank,
    showSignature: t.showSignature,
    showStamp: t.showStamp,
    showDescriptions: t.showDescriptions,
    showQr: t.showQr,
    showWatermark: t.showWatermark,
    watermarkText: t.watermarkText ?? '',
    footerText: t.footerText ?? '',
  };
}

const TOGGLES: { key: keyof Draft; label: string }[] = [
  { key: 'showGst', label: 'GSTIN / PAN' },
  { key: 'showBank', label: 'Bank details' },
  { key: 'showSignature', label: 'Signature block' },
  { key: 'showStamp', label: 'Company stamp' },
  { key: 'showDescriptions', label: 'Item descriptions' },
  { key: 'showQr', label: 'QR codes (UPI + share link)' },
  { key: 'showWatermark', label: 'Watermark' },
];

export default function TemplatesPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Draft | null>(null);
  const [archive, setArchive] = useState<Template | null>(null);

  const templates = useQuery({
    queryKey: ['templates'],
    queryFn: () => api.get<Template[]>('/templates'),
  });
  const company = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get<CompanyDefaults>('/company'),
  });

  const save = useMutation({
    mutationFn: (draft: Draft) => {
      const payload = {
        ...draft,
        description: draft.description || null,
        watermarkText: draft.watermarkText || null,
        footerText: draft.footerText || null,
      };
      return draft.id ? api.put<Template>(`/templates/${draft.id}`, payload) : api.post<Template>('/templates', payload);
    },
    onSuccess: (saved) => {
      toast.success(editing?.id ? `Template ${saved.name} updated` : `Template ${saved.name} created`);
      qc.invalidateQueries({ queryKey: ['templates'] });
      setEditing(null);
    },
    onError: (e) => toast.error('Could not save template', (e as ApiError).message),
  });

  const makeDefault = useMutation({
    mutationFn: async (template: Template | { key: BaseTemplate }) => {
      if ('id' in template) {
        await api.post(`/templates/${template.id}/default`);
        await api.patch('/company/defaults', { defaultTemplate: template.id });
      } else {
        await api.patch('/company/defaults', { defaultTemplate: template.key });
      }
    },
    onSuccess: () => {
      toast.success('Default template updated');
      qc.invalidateQueries({ queryKey: ['templates'] });
      qc.invalidateQueries({ queryKey: ['company'] });
    },
    onError: (e) => toast.error('Could not set default', (e as ApiError).message),
  });

  const archiveMutation = useMutation({
    mutationFn: (template: Template) => api.del(`/templates/${template.id}`),
    onSuccess: () => {
      toast.success('Template archived');
      qc.invalidateQueries({ queryKey: ['templates'] });
      setArchive(null);
    },
    onError: (e) => toast.error('Could not archive template', (e as ApiError).message),
  });

  const active = (templates.data ?? []).filter((t) => t.isActive);
  const archived = (templates.data ?? []).filter((t) => !t.isActive);
  const companyDefault = company.data?.defaultTemplate ?? 'classic';

  return (
    <div>
      <PageHeader
        title="PDF Templates"
        description="Branded A4 presets for quotations. Pick a built-in layout or create your own and make it the default."
        actions={
          <Button onClick={() => setEditing(emptyDraft())}><Plus size={14} /> New template</Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-white p-4 text-sm text-indigo-900 dark:border-indigo-900/60 dark:from-indigo-950/40 dark:to-slate-900 dark:text-indigo-100">
        <Sparkles size={18} className="shrink-0 text-indigo-500" />
        <p className="flex-1">
          Templates control colour, logo position, toggles, watermark and footer. Business details, bank account and signature come from your profile.
        </p>
        <Link to="/company?section=pdf" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300">
          Business branding <ArrowRight size={13} />
        </Link>
      </div>

      {/* Built-in layouts */}
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
        <Layers size={15} /> Built-in layouts
      </h2>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {BUILT_INS.map((t) => {
          const isDefault = companyDefault === t.key;
          return (
            <Card key={t.key} className={cn('overflow-hidden transition-shadow hover:shadow-md', isDefault && 'ring-2 ring-indigo-500')}>
              <div className={cn('h-16 bg-gradient-to-br', t.accent)} />
              <CardContent className="pt-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-800 dark:text-slate-100">{t.name}</h3>
                  {isDefault && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-200">
                      <Check size={11} /> Default
                    </span>
                  )}
                </div>
                <p className="mt-1 min-h-[40px] text-xs leading-relaxed text-slate-500 dark:text-slate-400">{t.blurb}</p>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant={isDefault ? 'outline' : 'default'} disabled={isDefault || makeDefault.isPending} onClick={() => makeDefault.mutate({ key: t.key })}>
                    <Star size={13} /> {isDefault ? 'In use' : 'Set default'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditing({ ...emptyDraft(), baseTemplate: t.key, name: `${t.name} (custom)` })}>
                    Customise
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Custom presets */}
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
        <Palette size={15} /> Your templates
      </h2>
      {templates.isLoading ? (
        <div className="flex items-center gap-2 py-10 text-sm text-slate-400"><Loader2 size={15} className="animate-spin" /> Loading templates…</div>
      ) : active.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
          <Palette size={28} className="mx-auto mb-3 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No custom templates yet</p>
          <p className="mt-1 text-xs text-slate-400">Start from a built-in layout, then tweak colour, toggles and watermark.</p>
          <Button className="mt-4" size="sm" onClick={() => setEditing(emptyDraft())}><Plus size={14} /> Create template</Button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {active.map((t) => (
            <Card key={t.id} className={cn('overflow-hidden transition-shadow hover:shadow-md', t.isDefault && 'ring-2 ring-indigo-500')}>
              <div className="h-2" style={{ backgroundColor: t.brandColor }} />
              <CardContent className="pt-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-800 dark:text-slate-100">{t.name}</h3>
                    <p className="text-[11px] uppercase tracking-wide text-slate-400">{t.baseTemplate} · {t.logoPosition} logo</p>
                  </div>
                  <span className="h-6 w-6 shrink-0 rounded-full border border-slate-200 dark:border-slate-600" style={{ backgroundColor: t.brandColor }} title={t.brandColor} />
                </div>
                {t.description && <p className="mt-2 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{t.description}</p>}
                <div className="mt-2 flex flex-wrap gap-1">
                  {t.isDefault && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-200">
                      <Check size={11} /> Default
                    </span>
                  )}
                  {t.showQr && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">QR</span>}
                  {t.showWatermark && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">Watermark</span>}
                  {!t.showBank && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-700 dark:bg-amber-900/40 dark:text-amber-200">No bank block</span>}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setEditing(toDraft(t))}><Pencil size={13} /> Edit</Button>
                  {!t.isDefault && (
                    <Button size="sm" variant="outline" disabled={makeDefault.isPending} onClick={() => makeDefault.mutate(t)}>
                      <Star size={13} /> Default
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => setArchive(t)}>
                    <Archive size={13} /> Archive
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <p className="mt-4 text-xs text-slate-400">
          {archived.length} archived template{archived.length === 1 ? '' : 's'} kept for old quotations.
        </p>
      )}

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent
          title={editing?.id ? 'Edit template' : 'New template'}
          description="Saved presets can be chosen per quotation or made the company default."
          className="max-w-2xl"
        >
          {editing && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label>Template name *</Label>
                <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Premium blue" />
              </div>
              <div className="sm:col-span-2">
                <Label>Description</Label>
                <Input value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} placeholder="Used for enterprise proposals" />
              </div>
              <div>
                <Label>Base layout</Label>
                <Select value={editing.baseTemplate} onChange={(e) => setEditing({ ...editing, baseTemplate: e.target.value as BaseTemplate })}>
                  <option value="classic">Classic</option>
                  <option value="modern">Modern</option>
                  <option value="minimal">Minimal</option>
                </Select>
              </div>
              <div>
                <Label>Logo position</Label>
                <Select value={editing.logoPosition} onChange={(e) => setEditing({ ...editing, logoPosition: e.target.value as LogoPosition })}>
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label>Brand colour</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    className="h-10 w-12 cursor-pointer rounded border border-slate-300 bg-white p-1 dark:border-slate-600"
                    value={editing.brandColor}
                    onChange={(e) => setEditing({ ...editing, brandColor: e.target.value })}
                  />
                  <Input value={editing.brandColor} onChange={(e) => setEditing({ ...editing, brandColor: e.target.value })} placeholder="#2163D9" />
                </div>
              </div>
              <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
                {TOGGLES.map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm dark:border-slate-600">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-blue-600"
                      checked={Boolean(editing[key])}
                      onChange={(e) => setEditing({ ...editing, [key]: e.target.checked })}
                    />
                    {label}
                  </label>
                ))}
              </div>
              {editing.showWatermark && (
                <div className="sm:col-span-2">
                  <Label>Watermark text</Label>
                  <Input value={editing.watermarkText} onChange={(e) => setEditing({ ...editing, watermarkText: e.target.value })} placeholder="DRAFT" />
                  <p className="mt-1 text-[11px] text-slate-400">Leave blank to use the quotation status (e.g. DRAFT).</p>
                </div>
              )}
              <div className="sm:col-span-2">
                <Label>Footer override</Label>
                <Textarea rows={2} value={editing.footerText} onChange={(e) => setEditing({ ...editing, footerText: e.target.value })} placeholder="Leave blank to use the business profile footer" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button
              disabled={!editing?.name.trim() || save.isPending}
              onClick={() => editing && save.mutate(editing)}
            >
              {save.isPending ? 'Saving…' : editing?.id ? 'Save changes' : 'Create template'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archive)}
        title="Archive template?"
        message={`"${archive?.name ?? ''}" will no longer appear for new quotations. Existing quotations that use it keep rendering exactly the same.`}
        confirmLabel="Archive"
        loading={archiveMutation.isPending}
        onConfirm={() => archive && archiveMutation.mutate(archive)}
        onCancel={() => setArchive(null)}
      />
    </div>
  );
}
