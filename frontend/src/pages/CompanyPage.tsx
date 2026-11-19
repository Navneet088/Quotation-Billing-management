import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Upload, Building2 } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Label, FieldError } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/common';
import { toast } from '@/store/toasts';
import { API_URL } from '@/services/api';

const companySchema = z.object({
  name: z.string().min(1, 'Company name is required'),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  address: z.string().optional(),
  state: z.string().optional(),
  city: z.string().optional(),
  pincode: z.string().optional(),
  stateCode: z.string().optional(),
  mobile: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  website: z.string().optional(),
  bankName: z.string().optional(),
  accountHolder: z.string().optional(),
  accountNumber: z.string().optional(),
  ifsc: z.string().optional(),
  upiId: z.string().optional(),
  termsConditions: z.string().optional(),
});

type CompanyForm = z.infer<typeof companySchema>;

export default function CompanyPage() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['company'], queryFn: () => api.get<Record<string, unknown>>('/company') });

  const {
    register, handleSubmit, reset, formState: { errors, isDirty },
  } = useForm<CompanyForm>({ resolver: zodResolver(companySchema) });

  useEffect(() => {
    if (data) reset({ ...(data as object as CompanyForm), email: (data.email as string) ?? '' });
  }, [data, reset]);

  const save = useMutation({
    mutationFn: (values: CompanyForm) => api.put('/company', { ...values, email: values.email || undefined }),
    onSuccess: () => {
      toast.success('Company profile saved');
      qc.invalidateQueries({ queryKey: ['company'] });
    },
    onError: (e) => toast.error('Could not save profile', (e as ApiError).message),
  });

  const upload = useMutation({
    mutationFn: ({ field, file }: { field: 'logo' | 'signature'; file: File }) => {
      const fd = new FormData();
      fd.append(field, file);
      return api.postForm<{ logoPath?: string; signaturePath?: string }>(`/company/${field}`, fd);
    },
    onSuccess: (_d, v) => {
      toast.success(v.field === 'logo' ? 'Logo uploaded' : 'Signature uploaded');
      qc.invalidateQueries({ queryKey: ['company'] });
    },
    onError: (e) => toast.error('Upload failed', (e as ApiError).message),
  });

  const logoPath = (data?.logoPath as string | null) ?? null;
  const signaturePath = (data?.signaturePath as string | null) ?? null;

  const onFile = (field: 'logo' | 'signature') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) upload.mutate({ field, file });
    e.target.value = '';
  };

  return (
    <div>
      <PageHeader title="Company Profile" description="This information is automatically printed on every document you generate." />
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>Business identity</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label>Company Name *</Label>
                <Input {...register('name')} placeholder="Acme Traders Pvt Ltd" />
                <FieldError message={errors.name?.message} />
              </div>
              <div>
                <Label>GSTIN</Label>
                <Input {...register('gstin')} placeholder="27ABCDE1234F1Z5" className="uppercase" />
                <FieldError message={errors.gstin?.message} />
              </div>
              <div>
                <Label>PAN</Label>
                <Input {...register('pan')} placeholder="ABCDE1234F" className="uppercase" />
                <FieldError message={errors.pan?.message} />
              </div>
              <div>
                <Label>Mobile Number</Label>
                <Input {...register('mobile')} placeholder="9876543210" />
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
              <div>
                <Label>State</Label>
                <Input {...register('state')} placeholder="Maharashtra" />
              </div>
              <div>
                <Label>State Code</Label>
                <Input {...register('stateCode')} placeholder="27" maxLength={2} className="uppercase" />
              </div>
              <div>
                <Label>City</Label>
                <Input {...register('city')} placeholder="Mumbai" />
              </div>
              <div>
                <Label>PIN Code</Label>
                <Input {...register('pincode')} placeholder="400001" maxLength={6} />
              </div>
              <div className="sm:col-span-2">
                <Label>Address</Label>
                <Textarea {...register('address')} rows={2} placeholder="Shop 12, Industrial Estate, Andheri East…" />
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
              <p className="text-[11px] text-slate-400">Uploads are limited to 5 MB. Images appear in the header and footer of generated PDFs.</p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader><CardTitle>Bank & UPI details (printed on invoices)</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><Label>Bank Name</Label><Input {...register('bankName')} /></div>
            <div><Label>Account Holder</Label><Input {...register('accountHolder')} /></div>
            <div><Label>Account Number</Label><Input {...register('accountNumber')} /></div>
            <div>
              <Label>IFSC</Label>
              <Input {...register('ifsc')} placeholder="HDFC0000123" className="uppercase" />
              <FieldError message={errors.ifsc?.message} />
            </div>
            <div>
              <Label>UPI ID</Label>
              <Input {...register('upiId')} placeholder="company@upi" />
              <FieldError message={errors.upiId?.message} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Default Terms & Conditions</CardTitle></CardHeader>
          <CardContent>
            <Textarea {...register('termsConditions')} rows={4} placeholder="1. Payment due within 15 days…&#10;2. Goods once sold will not be taken back…" />
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => data && reset(data as object as CompanyForm)} disabled={!isDirty}>Reset</Button>
          <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save profile'}</Button>
        </div>
      </form>
    </div>
  );
}
