import { z } from 'zod';

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const text = z.string().trim();
const pattern = (re: RegExp, msg: string, upper = false) =>
  z.string().trim().transform((v) => (upper ? v.toUpperCase() : v)).refine((v) => v === '' || re.test(v), msg);

// Every field is a string in the form (blank allowed); the API turns blanks into null.
export const companyFormSchema = z.object({
  name: text.min(1, 'Company name is required').max(150),
  gstin: pattern(GSTIN, 'Invalid GSTIN', true),
  pan: pattern(PAN, 'Invalid PAN', true),
  address: text.max(500),
  city: text.max(100),
  state: text.max(100),
  stateCode: pattern(/^\d{2}$/, 'State code must be 2 digits'),
  pincode: pattern(/^\d{6}$/, 'PIN code must be 6 digits'),
  mobile: pattern(/^[+\d][\d\s-]{6,17}$/, 'Invalid mobile number'),
  email: pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email'),
  website: text.max(200),
  bankName: text.max(100),
  accountNumber: pattern(/^\d{6,20}$/, 'Account number must be 6-20 digits'),
  ifsc: pattern(IFSC, 'Invalid IFSC', true),
  upiId: pattern(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, 'Invalid UPI ID (e.g. name@bank)'),
  termsConditions: z.string().max(4000),
});

export type CompanyFormValues = z.infer<typeof companyFormSchema>;
