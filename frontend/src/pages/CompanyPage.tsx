import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowLeft, ArrowRight, Building2, Check, FileText, Landmark, MapPin, Stamp, Upload,
} from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Label, FieldError } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/common';
import { cn } from '@/lib/utils';
import { toast } from '@/store/toasts';

const companySchema = z.object({
  name: z.string().min(1, 'Business name is required'),
  businessType: z.string().optional(),
  category: z.string().optional(),
  description: z.string().optional(),
  contactPerson: z.string().optional(),
  gstRegistered: z.boolean().default(false),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  gstState: z.string().optional(),
  registrationType: z.enum(['REGULAR', 'COMPOSITION', 'UNREGISTERED']).default('UNREGISTERED'),
  addressLine1: z.string().optional(),
  addressLine2: z.string().optional(),
  country: z.string().optional(),
  state: z.string().optional(),
  city: z.string().optional(),
  pincode: z.string().optional(),
  stateCode: z.string().optional(),
  mobile: z.string().optional(),
  alternateMobile: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  website: z.string().optional(),
  bankName: z.string().optional(),
  accountHolder: z.string().optional(),
  accountNumber: z.string().optional(),
  ifsc: z.string().optional(),
  bankBranch: z.string().optional(),
  upiId: z.string().optional(),
  signatoryName: z.string().optional(),
  currency: z.string().optional(),
  quotationPrefix: z.string().optional(),
  quotationNumberFormat: z.enum(['YEAR', 'FY', 'PLAIN']).default('YEAR'),
  quotationNumberPadding: z.coerce.number().int().min(1).max(10).default(4),
  defaultValidityDays: z.coerce.number().int().min(0).max(365).optional(),
  defaultTaxMode: z.enum(['INTRA_STATE', 'INTER_STATE', 'NONE']).optional(),
  defaultTerms: z.string().optional(),
  defaultNotes: z.string().optional(),
  paymentTerms: z.string().optional(),
  deliveryTimeline: z.string().optional(),
  warranty: z.string().optional(),
  thankYouMessage: z.string().optional(),
  defaultPdfLanguage: z.enum(['EN', 'HI']).default('EN'),
  defaultTemplate: z.string().default('classic'),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #2163D9').or(z.literal('')).optional(),
  logoPosition: z.enum(['left', 'center', 'right']).default('left'),
  showGst: z.boolean().default(true),
  showBank: z.boolean().default(true),
  showSignature: z.boolean().default(true),
  showStamp: z.boolean().default(true),
  showDescriptions: z.boolean().default(true),
  pdfFooter: z.string().optional(),
}).refine((v) => !v.gstRegistered || Boolean(v.gstin?.trim()), {
  message: 'GSTIN is required when GST registration is enabled',
  path: ['gstin'],
});

type CompanyForm = z.infer<typeof companySchema>;

const STEPS = [
  { key: 'business', title: 'Business', description: 'Identity and contact', icon: Building2 },
  { key: 'address', title: 'Address', description: 'Registered location', icon: MapPin },
  { key: 'tax', title: 'Tax', description: 'GST registration', icon: FileText },
  { key: 'bank', title: 'Bank & branding', description: 'Payments, PDF and defaults', icon: Landmark },
] as const;

const STEP_FIELDS: (keyof CompanyForm)[][] = [
  ['name', 'businessType', 'category', 'description', 'contactPerson', 'signatoryName', 'mobile', 'alternateMobile', 'email', 'website'],
  ['addressLine1', 'addressLine2', 'country', 'state', 'city', 'pincode', 'stateCode'],
  ['gstRegistered', 'gstin', 'pan', 'registrationType', 'gstState'],
  [
    'bankName', 'accountHolder', 'accountNumber', 'ifsc', 'bankBranch', 'upiId',
    'currency', 'quotationPrefix', 'quotationNumberFormat', 'quotationNumberPadding',
    'defaultValidityDays', 'defaultTaxMode', 'defaultNotes', 'paymentTerms',
    'deliveryTimeline', 'warranty', 'thankYouMessage', 'defaultTemplate',
    'defaultPdfLanguage', 'brandColor', 'logoPosition', 'pdfFooter',
    'showGst', 'showBank', 'showSignature', 'showStamp', 'showDescriptions', 'defaultTerms',
  ],
];

export default function CompanyPage() {
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const onboarding = searchParams.get('onboarding') === '1';
  const [step, setStep] = useState(0);

  const { data } = useQuery({ queryKey: ['company'], queryFn: () => api.get<Record<string, unknown>>('/company') });
  const templates = useQuery({
    queryKey: ['templates'],
    queryFn: () => api.get<{ id: string; name: string; isActive: boolean }[]>('/templates'),
  });

  // The sidebar links straight to "PDF Templates" via ?section=pdf.
  useEffect(() => {
    if (searchParams.get('section') !== 'pdf' || !data) return;
    setStep(3);
    const id = window.setTimeout(() => {
      document.getElementById('pdf-settings')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 180);
    return () => window.clearTimeout(id);
  }, [searchParams, data]);

  const {
    register, handleSubmit, reset, control, trigger, formState: { errors, isDirty },
  } = useForm<CompanyForm>({ resolver: zodResolver(companySchema), defaultValues: { gstRegistered: false } });

  useEffect(() => {
    if (data) {
      reset({
        ...(data as object as CompanyForm),
        email: (data.email as string) ?? '',
        gstRegistered: Boolean(data.gstRegistered),
        defaultPdfLanguage: (data.defaultPdfLanguage as CompanyForm['defaultPdfLanguage']) ?? 'EN',
        defaultTemplate: (data.defaultTemplate as CompanyForm['defaultTemplate']) ?? 'classic',
        logoPosition: (data.logoPosition as CompanyForm['logoPosition']) ?? 'left',
        registrationType: (data.registrationType as CompanyForm['registrationType']) ?? 'UNREGISTERED',
        showGst: data.showGst !== false,
        showBank: data.showBank !== false,
        showSignature: data.showSignature !== false,
        showStamp: data.showStamp !== false,
        showDescriptions: data.showDescriptions !== false,
      });
    }
  }, [data, reset]);

  const gstRegistered = useWatch({ control, name: 'gstRegistered' });

  const save = useMutation({
    mutationFn: (values: CompanyForm) => api.put('/company', {
      ...values,
      email: values.email || undefined,
      gstin: values.gstRegistered ? values.gstin || undefined : undefined,
      brandColor: values.brandColor || undefined,
    }),
    onSuccess: () => {
      toast.success('Business profile saved');
      qc.invalidateQueries({ queryKey: ['company'] });
    },
    onError: (e) => toast.error('Could not save profile', (e as ApiError).message),
  });

  const upload = useMutation({
    mutationFn: ({ field, file }: { field: 'logo' | 'signature' | 'stamp'; file: File }) => {
      const fd = new FormData();
      fd.append(field, file);
      return api.postForm<Record<string, string>>(`/company/${field}`, fd);
    },
    onSuccess: (_d, v) => {
      toast.success(v.field === 'logo' ? 'Logo uploaded' : v.field === 'signature' ? 'Signature uploaded' : 'Stamp uploaded');
      qc.invalidateQueries({ queryKey: ['company'] });
    },
    onError: (e) => toast.error('Upload failed', (e as ApiError).message),
  });

  const logoPath = (data?.logoPath as string | null) ?? null;
  const signaturePath = (data?.signaturePath as string | null) ?? null;
  const stampPath = (data?.stampPath as string | null) ?? null;

  const onFile = (field: 'logo' | 'signature' | 'stamp') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) upload.mutate({ field, file });
    e.target.value = '';
  };

  const next = async () => {
    const ok = await trigger(STEP_FIELDS[step], { shouldFocus: true });
    if (ok) setStep((current) => Math.min(current + 1, STEPS.length - 1));
  };

  return (
    <div>
      <PageHeader
        title="Business Profile"
        description="Company identity, branding and quotation/PDF defaults. This information is printed on every quotation."
      />

      {onboarding && (
        <div className="mb-4 rounded-2xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-sm text-blue-800 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-blue-200">
          <p className="font-semibold">Welcome! Let&apos;s set up your business.</p>
          <p className="mt-0.5 text-xs text-blue-700/80 dark:text-blue-200/70">
            Complete the four steps below. You can change any of these details later.
          </p>
        </div>
      )}

      {/* Stepper */}
      <ol className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STEPS.map((item, index) => {
          const Icon = item.icon;
          const done = index < step;
          const active = index === step;
          return (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => setStep(index)}
                aria-current={active ? 'step' : undefined}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all',
                  active
                    ? 'border-blue-600 bg-blue-50 shadow-sm dark:border-blue-500 dark:bg-blue-500/10'
                    : done
                      ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-500/10'
                      : 'border-slate-200 bg-white/80 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900/70',
                )}
              >
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white shadow-sm',
                    active
                      ? 'bg-gradient-to-br from-blue-500 to-indigo-600'
                      : done
                        ? 'bg-emerald-500'
                        : 'bg-slate-300 dark:bg-slate-700',
                  )}
                >
                  {done ? <Check size={15} /> : <Icon size={15} />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{item.title}</span>
                  <span className="block truncate text-[10px] text-slate-400">{item.description}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4">
        {step === 0 && (
          <Card>
            <CardHeader><CardTitle>Business identity</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label>Business / Company Name *</Label>
                <Input {...register('name')} placeholder="Acme Traders Pvt Ltd" />
                <FieldError message={errors.name?.message} />
              </div>
              <div>
                <Label>Business Type</Label>
                <Input {...register('businessType')} placeholder="e.g. Retail, Manufacturing" />
              </div>
              <div>
                <Label>Category</Label>
                <Input {...register('category')} placeholder="e.g. Furniture & Interiors" />
              </div>
              <div className="sm:col-span-2">
                <Label>Business Description</Label>
                <Textarea rows={2} {...register('description')} placeholder="A short introduction printed on your profile" />
              </div>
              <div>
                <Label>Primary Contact Person</Label>
                <Input {...register('contactPerson')} placeholder="Full name" />
              </div>
              <div>
                <Label>Authorized Signatory Name</Label>
                <Input {...register('signatoryName')} placeholder="Name shown under the signature" />
              </div>
              <div>
                <Label>Mobile Number</Label>
                <Input {...register('mobile')} placeholder="9876543210" />
              </div>
              <div>
                <Label>Alternate Mobile</Label>
                <Input {...register('alternateMobile')} placeholder="Optional" />
              </div>
              <div>
                <Label>Email</Label>
                <Input {...register('email')} placeholder="accounts@company.com" />
                <FieldError message={errors.email?.message} />
              </div>
              <div>
                <Label>Website</Label>
                <Input {...register('website')} placeholder="www.company.com" />
              </div>
            </CardContent>
          </Card>
        )}

        {step === 1 && (
          <Card>
            <CardHeader><CardTitle>Registered address</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <Label>Address Line 1</Label>
                <Input {...register('addressLine1')} placeholder="Shop 12, Industrial Estate" />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <Label>Address Line 2</Label>
                <Input {...register('addressLine2')} placeholder="Andheri East, Mumbai" />
              </div>
              <div>
                <Label>City</Label>
                <Input {...register('city')} placeholder="Mumbai" />
              </div>
              <div>
                <Label>State</Label>
                <Input {...register('state')} placeholder="Maharashtra" />
              </div>
              <div>
                <Label>State Code</Label>
                <Input {...register('stateCode')} placeholder="27" maxLength={2} className="uppercase" />
              </div>
              <div>
                <Label>PIN Code</Label>
                <Input {...register('pincode')} placeholder="400001" maxLength={6} />
              </div>
              <div>
                <Label>Country</Label>
                <Input {...register('country')} placeholder="India" />
              </div>
            </CardContent>
          </Card>
        )}

        {step === 2 && (
          <Card>
            <CardHeader><CardTitle>GST & tax registration</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-600">
                  <input type="checkbox" className="h-4 w-4 accent-blue-600" {...register('gstRegistered')} />
                  This business is registered for GST
                </label>
              </div>
              <div>
                <Label>GSTIN {gstRegistered ? '*' : ''}</Label>
                <Input {...register('gstin')} placeholder="27ABCDE1234F1Z5" className="uppercase" disabled={!gstRegistered} />
                <FieldError message={errors.gstin?.message} />
              </div>
              <div>
                <Label>PAN</Label>
                <Input {...register('pan')} placeholder="ABCDE1234F" className="uppercase" />
              </div>
              <div>
                <Label>Registration Type</Label>
                <Select {...register('registrationType')} disabled={!gstRegistered}>
                  <option value="REGULAR">Regular</option>
                  <option value="COMPOSITION">Composition</option>
                  <option value="UNREGISTERED">Unregistered</option>
                </Select>
              </div>
              <div>
                <Label>GST State</Label>
                <Input {...register('gstState')} placeholder="Maharashtra" />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <p className="text-xs text-slate-400">
                  Non-GST businesses can leave this section blank. A valid GSTIN is required only when the checkbox above is selected.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 3 && (
          <>
            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader><CardTitle>Bank & UPI details</CardTitle></CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">
                  <div><Label>Bank Name</Label><Input {...register('bankName')} /></div>
                  <div><Label>Account Holder</Label><Input {...register('accountHolder')} /></div>
                  <div>
                    <Label>Account Number</Label>
                    <Input {...register('accountNumber')} placeholder={data?.accountNumberMasked ? `Saved: ${String(data.accountNumberMasked)}` : ''} />
                    <p className="mt-1 text-[10px] text-slate-400">Encrypted at rest. Leave the masked value untouched to keep the saved number.</p>
                  </div>
                  <div>
                    <Label>IFSC</Label>
                    <Input {...register('ifsc')} placeholder="HDFC0000123" className="uppercase" />
                    <FieldError message={errors.ifsc?.message} />
                  </div>
                  <div><Label>Branch</Label><Input {...register('bankBranch')} /></div>
                  <div>
                    <Label>UPI ID</Label>
                    <Input {...register('upiId')} placeholder="company@upi" />
                    <FieldError message={errors.upiId?.message} />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>Branding</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label>Company Logo</Label>
                    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-slate-300 p-4 dark:border-slate-600">
                      {logoPath ? (
                        <img src={api.downloadUrl(`/uploads/${logoPath}`)} alt="Company logo" className="max-h-20 object-contain" />
                      ) : (
                        <Building2 size={26} className="text-slate-300" />
                      )}
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
                        <Upload size={13} /> {logoPath ? 'Replace logo' : 'Upload logo (PNG/JPG)'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFile('logo')} />
                      </label>
                    </div>
                  </div>
                  <div>
                    <Label>Authorized Signature</Label>
                    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-slate-300 p-4 dark:border-slate-600">
                      {signaturePath ? (
                        <img src={api.downloadUrl(`/uploads/${signaturePath}`)} alt="Signature" className="max-h-16 object-contain" />
                      ) : (
                        <span className="text-2xl text-slate-300">✍</span>
                      )}
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
                        <Upload size={13} /> {signaturePath ? 'Replace signature' : 'Upload signature image'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFile('signature')} />
                      </label>
                    </div>
                  </div>
                  <div>
                    <Label>Company Stamp</Label>
                    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-slate-300 p-4 dark:border-slate-600">
                      {stampPath ? (
                        <img src={api.downloadUrl(`/uploads/${stampPath}`)} alt="Company stamp" className="max-h-16 object-contain" />
                      ) : (
                        <Stamp size={24} className="text-slate-300" />
                      )}
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
                        <Upload size={13} /> {stampPath ? 'Replace stamp' : 'Upload stamp image'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFile('stamp')} />
                      </label>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">Uploads are limited to 5 MB. Images appear on generated PDFs.</p>
                </CardContent>
              </Card>
            </div>

            <Card id="pdf-settings" className="scroll-mt-24">
              <CardHeader><CardTitle>PDF template &amp; branding defaults</CardTitle></CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <Label>Default Template</Label>
                  <Select {...register('defaultTemplate')}>
                    <option value="classic">Classic</option>
                    <option value="modern">Modern</option>
                    <option value="minimal">Minimal</option>
                    {(templates.data ?? []).filter((t) => t.isActive).map((t) => (
                      <option key={t.id} value={t.id}>{t.name} (custom)</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Default PDF Language</Label>
                  <Select {...register('defaultPdfLanguage')}>
                    <option value="EN">English</option>
                    <option value="HI">हिन्दी (Hindi)</option>
                  </Select>
                </div>
                <div>
                  <Label>Brand Colour</Label>
                  <div className="flex items-center gap-2">
                    <input type="color" className="h-10 w-12 cursor-pointer rounded border border-slate-300 bg-white p-1 dark:border-slate-600" {...register('brandColor')} />
                    <Input {...register('brandColor')} placeholder="#2163D9" />
                  </div>
                  <FieldError message={errors.brandColor?.message} />
                </div>
                <div>
                  <Label>Logo Position</Label>
                  <Select {...register('logoPosition')}>
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Label>PDF Footer</Label>
                  <Input {...register('pdfFooter')} placeholder="Leave blank for the generated date" />
                </div>
                <div className="grid gap-2 sm:col-span-2 lg:col-span-3 sm:grid-cols-2 lg:grid-cols-3">
                  {([
                    ['showGst', 'Show GSTIN / PAN'],
                    ['showBank', 'Show bank details'],
                    ['showSignature', 'Show signature block'],
                    ['showStamp', 'Show company stamp'],
                    ['showDescriptions', 'Show item descriptions'],
                  ] as const).map(([field, label]) => (
                    <label key={field} className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm dark:border-slate-600">
                      <input type="checkbox" className="h-4 w-4 accent-blue-600" {...register(field)} />
                      {label}
                    </label>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Quotation defaults</CardTitle></CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                <div><Label>Currency</Label><Input {...register('currency')} placeholder="INR" /></div>
                <div><Label>Quotation Prefix</Label><Input {...register('quotationPrefix')} placeholder="QT" className="uppercase" /></div>
                <div>
                  <Label>Number Format</Label>
                  <Select {...register('quotationNumberFormat')}>
                    <option value="YEAR">QT-2026-0001 (calendar year)</option>
                    <option value="FY">QT/2026-27/00001 (financial year)</option>
                    <option value="PLAIN">QT-0001 (plain)</option>
                  </Select>
                </div>
                <div>
                  <Label>Number Padding</Label>
                  <Input type="number" min="1" max="10" {...register('quotationNumberPadding')} />
                  <FieldError message={errors.quotationNumberPadding?.message} />
                </div>
                <div><Label>Default Validity (days)</Label><Input type="number" min="0" max="365" {...register('defaultValidityDays')} /></div>
                <div>
                  <Label>Default Tax Mode</Label>
                  <Select {...register('defaultTaxMode')}>
                    <option value="INTRA_STATE">CGST + SGST (intra-state)</option>
                    <option value="INTER_STATE">IGST (inter-state)</option>
                    <option value="NONE">Non-GST</option>
                  </Select>
                </div>
                <div className="sm:col-span-2"><Label>Default Notes</Label><Textarea rows={2} {...register('defaultNotes')} /></div>
                <div className="sm:col-span-2"><Label>Payment Terms</Label><Textarea rows={2} {...register('paymentTerms')} /></div>
                <div><Label>Delivery Timeline</Label><Input {...register('deliveryTimeline')} /></div>
                <div><Label>Warranty</Label><Input {...register('warranty')} /></div>
                <div className="sm:col-span-2"><Label>Thank-you Message</Label><Input {...register('thankYouMessage')} /></div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Default Terms &amp; Conditions</CardTitle></CardHeader>
              <CardContent>
                <Textarea {...register('defaultTerms')} rows={4} placeholder="1. Payment due within 15 days…&#10;2. Goods once sold will not be taken back…" />
              </CardContent>
            </Card>
          </>
        )}

        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 shadow-lg shadow-slate-900/5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
              <ArrowLeft size={15} /> Back
            </Button>
            <Button type="button" variant="ghost" onClick={() => data && reset(data as object as CompanyForm)} disabled={!isDirty}>
              Reset
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-slate-400 sm:inline">Step {step + 1} of {STEPS.length}</span>
            {step < STEPS.length - 1 ? (
              <Button type="button" onClick={next}>
                Next <ArrowRight size={15} />
              </Button>
            ) : (
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? 'Saving…' : 'Save profile'}
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
