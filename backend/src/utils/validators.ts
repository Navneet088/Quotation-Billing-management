import { z } from 'zod';

/**
 * Standard GSTIN: 2-digit state code + 10-char PAN (5 letters, 4 digits, 1 letter)
 * + entity code + 'Z' + checksum letter. Uppercase enforced by transform.
 */
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;

export const optionalGstin = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => (v === '' ? null : v))
  .refine((v) => v === null || GSTIN_REGEX.test(v), 'Invalid GSTIN format (e.g. 27ABCDE1234F1Z5)')
  .nullish();

export const optionalPincode = z
  .string()
  .trim()
  .transform((v) => (v === '' ? null : v))
  .refine((v) => v === null || /^[1-9][0-9]{5}$/.test(v), 'PIN code must be 6 digits')
  .nullish();

export const optionalStateCode = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => (v === '' ? null : v))
  .refine((v) => v === null || /^[0-9]{2}$/.test(v), 'State code must be 2 digits')
  .nullish();

export const optionalIfsc = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => (v === '' ? null : v))
  .refine((v) => v === null || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v), 'Invalid IFSC code')
  .nullish();

export const optionalPan = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => (v === '' ? null : v))
  .refine((v) => v === null || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v), 'Invalid PAN format')
  .nullish();

export const optionalUpiId = z
  .string()
  .trim()
  .transform((v) => (v === '' ? null : v))
  .refine((v) => v === null || /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(v), 'Invalid UPI ID')
  .nullish();

export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => (v === '' ? null : v))
  .refine((v) => v === null || z.string().email().safeParse(v).success, 'Invalid email')
  .nullish();

export const optionalMobile = z
  .string()
  .trim()
  .transform((v) => (v === '' ? null : v))
  .refine((v) => v === null || /^[0-9+\-\s()]{6,15}$/.test(v), 'Invalid mobile number')
  .nullish();

/** Trims strings and collapses '' to null so optional columns stay NULL rather than ''. */
export const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === '' ? null : v))
  .nullish();

export const money = z.coerce.number().min(0).max(999_999_999);
