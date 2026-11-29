import { z } from 'zod';

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** Blank strings become null so optional fields can be cleared. */
const blankToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const optional = <T extends z.ZodTypeAny>(s: T) => z.preprocess(blankToNull, s.nullable().optional());
const upper = (v: unknown) => (typeof v === 'string' ? v.trim().toUpperCase() : v);

export const companySchema = z.object({
  name: z.string().trim().min(1, 'Company name is required').max(150),
  gstin: optional(z.preprocess(upper, z.string().regex(GSTIN, 'Invalid GSTIN'))),
  pan: optional(z.preprocess(upper, z.string().regex(PAN, 'Invalid PAN'))),
  address: optional(z.string().trim().max(500)),
  city: optional(z.string().trim().max(100)),
  state: optional(z.string().trim().max(100)),
  stateCode: optional(z.string().regex(/^\d{2}$/, 'State code must be 2 digits')),
  pincode: optional(z.string().regex(/^\d{6}$/, 'PIN code must be 6 digits')),
  mobile: optional(z.string().trim().regex(/^[+\d][\d\s-]{6,17}$/, 'Invalid mobile number')),
  email: optional(z.string().trim().email('Invalid email')),
  website: optional(z.string().trim().max(200)),
  bankName: optional(z.string().trim().max(100)),
  accountNumber: optional(z.string().trim().regex(/^\d{6,20}$/, 'Account number must be 6-20 digits')),
  ifsc: optional(z.preprocess(upper, z.string().regex(IFSC, 'Invalid IFSC'))),
  upiId: optional(z.string().trim().regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, 'Invalid UPI ID')),
  termsConditions: optional(z.string().max(4000)),
});

export type CompanyInput = z.infer<typeof companySchema>;

export const settingsSchema = z.object({
  currency: z.string().trim().length(3).toUpperCase().optional(),
  gstEnabled: z.boolean().optional(),
  theme: z.enum(['light', 'dark']).optional(),
  decimalPrecision: z.number().int().min(0).max(4).optional(),
  invoiceFooter: optional(z.string().max(500)),
  useFinancialYear: z.boolean().optional(),
  fyStartMonth: z.number().int().min(1).max(12).optional(),
  prefixes: z.record(z.enum(['QUOTATION', 'INVOICE', 'PROFORMA', 'PURCHASE_ORDER', 'DELIVERY_NOTE', 'RECEIPT', 'CREDIT_NOTE', 'DEBIT_NOTE']), z.string().trim().regex(/^[A-Za-z0-9]{1,8}$/, 'Prefix must be 1-8 letters/digits')).optional(),
  autoBackup: z.boolean().optional(),
  backupFrequency: optional(z.enum(['DAILY', 'WEEKLY', 'MONTHLY'])),
});

export type SettingsInput = z.infer<typeof settingsSchema>;
