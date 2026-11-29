import { useEffect } from 'react';
import { FormProvider, useForm, useFormContext } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Save } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import ImageUploadField from '@/components/common/ImageUploadField';
import { useCompany, useSaveCompany } from '@/hooks/useCompany';
import { companyFormSchema, CompanyFormValues } from '@/validations/company';
import { toast } from '@/store/toast';
import type { Company } from '@/types';

const EMPTY: CompanyFormValues = {
  name: '', gstin: '', pan: '', address: '', city: '', state: '', stateCode: '', pincode: '',
  mobile: '', email: '', website: '', bankName: '', accountNumber: '', ifsc: '', upiId: '', termsConditions: '',
};

function toForm(c: Company | null | undefined): CompanyFormValues {
  if (!c) return EMPTY;
  const v = { ...EMPTY };
  (Object.keys(EMPTY) as (keyof CompanyFormValues)[]).forEach((k) => { v[k] = (c[k] as string | null) ?? ''; });
  return v;
}

const input = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-800';

// Defined at module level so React keeps the same component between renders
// (defining it inside the page would remount inputs and drop focus on each keystroke).
function Field({ name, label, wide, ...rest }: { name: keyof CompanyFormValues; label: string; wide?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  const { register, formState: { errors } } = useFormContext<CompanyFormValues>();
  return (
    <label className={`block text-sm ${wide ? 'md:col-span-2' : ''}`}>
      <span className="mb-1 block text-slate-600 dark:text-slate-300">{label}</span>
      <input className={input} {...register(name)} {...rest} />
      {errors[name] && <span className="mt-1 block text-xs text-red-600">{errors[name]?.message}</span>}
    </label>
  );
}

export default function CompanyProfilePage() {
  const { data: company, isLoading } = useCompany();
  const save = useSaveCompany();
  const form = useForm<CompanyFormValues>({
    resolver: zodResolver(companyFormSchema),
    defaultValues: EMPTY,
  });
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = form;

  useEffect(() => { if (!isLoading) reset(toForm(company)); }, [company, isLoading, reset]);

  const onSubmit = handleSubmit((values) =>
    save.mutate(values, {
      onSuccess: () => toast.success('Company profile saved'),
      onError: (e) => toast.error((e as Error).message),
    }),
  );

  if (isLoading) return <p className="text-slate-500">Loading…</p>;

  return (
    <div className="max-w-4xl">
      <PageHeader title="Company Profile" subtitle="Appears on every quotation, invoice and other document you generate." />
      <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-6" noValidate>
        <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
          <h2 className="mb-3 font-medium">Business details</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field name="name" label="Company name *" wide />
            <Field name="gstin" label="GSTIN" maxLength={15} placeholder="22AAAAA0000A1Z5" />
            <Field name="pan" label="PAN" maxLength={10} placeholder="AAAAA0000A" />
            <Field name="address" label="Address" wide />
            <Field name="city" label="City" />
            <Field name="state" label="State" />
            <Field name="stateCode" label="State code (auto from GSTIN if blank)" maxLength={2} />
            <Field name="pincode" label="PIN code" maxLength={6} inputMode="numeric" />
            <Field name="mobile" label="Mobile" type="tel" />
            <Field name="email" label="Email" type="email" />
            <Field name="website" label="Website" wide />
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
          <h2 className="mb-3 font-medium">Bank & payment</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field name="bankName" label="Bank name" />
            <Field name="accountNumber" label="Account number" inputMode="numeric" />
            <Field name="ifsc" label="IFSC" maxLength={11} placeholder="HDFC0001234" />
            <Field name="upiId" label="UPI ID" placeholder="name@bank" />
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
          <h2 className="mb-3 font-medium">Default terms & conditions</h2>
          <textarea rows={5} className={input} {...register('termsConditions')} />
          {errors.termsConditions && <span className="text-xs text-red-600">{errors.termsConditions.message}</span>}
        </section>

        <div className="flex items-center gap-3">
          <button type="submit" disabled={save.isPending || !isDirty} className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50">
            <Save size={16} /> {save.isPending ? 'Saving…' : 'Save profile'}
          </button>
          {!isDirty && company && <span className="text-xs text-slate-500">All changes saved</span>}
        </div>
      </form>
      </FormProvider>

      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <ImageUploadField kind="logo" label="Logo" path={company?.logoPath ?? null} disabled={!company} />
        <ImageUploadField kind="signature" label="Authorized signature" path={company?.signaturePath ?? null} disabled={!company} />
      </section>
    </div>
  );
}
