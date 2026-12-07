import { Business, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { currentBusinessId } from '../config/tenant';
import { notFound } from '../utils/http';
import { deleteUpload } from './storage.service';
import { decryptField, encryptField, maskAccountNumber } from './crypto.service';

/**
 * Business profile for the active tenant (falls back to the bootstrapped owner).
 * `address` and `termsConditions` are kept as read-only aliases so the large
 * number of existing document services that predate the SRD v2 profile schema
 * keep working unchanged.
 *
 * The bank account number is encrypted at rest and only decrypted for the
 * authenticated owner's own profile; `accountNumberMasked` is available for
 * read-only summaries.
 */
export type BusinessProfile = Business & {
  address: string | null;
  termsConditions: string | null;
  accountNumberMasked: string | null;
};

export async function getProfile(businessId = currentBusinessId()): Promise<BusinessProfile> {
  let profile = await prisma.business.findUnique({ where: { id: businessId } });
  if (!profile) {
    // Defensive fallback so PDFs and single-owner installs keep working even if
    // the bootstrap row was recreated with a different id.
    profile = await prisma.business.findFirst({ orderBy: { createdAt: 'asc' } });
  }
  if (!profile) throw notFound('Business profile');
  const accountNumber = decryptField(profile.accountNumber);
  return {
    ...profile,
    accountNumber,
    accountNumberMasked: maskAccountNumber(accountNumber),
    address: [profile.addressLine1, profile.addressLine2].filter(Boolean).join(', ') || null,
    termsConditions: profile.defaultTerms,
  };
}

export type UpdateCompanyData = Prisma.BusinessUncheckedUpdateInput;

export async function updateProfile(businessId: string, data: UpdateCompanyData) {
  const existing = await getProfile(businessId);
  const next: UpdateCompanyData = { ...data };

  // Encrypt a new account number before it touches the database. A masked
  // value coming back from the UI (•••• 1234) must not overwrite the real one.
  if (typeof next.accountNumber === 'string') {
    const value = next.accountNumber.trim();
    if (!value) next.accountNumber = null;
    else if (/[*•]/.test(value)) delete next.accountNumber;
    else next.accountNumber = encryptField(value);
  }

  const updated = await prisma.business.update({ where: { id: existing.id }, data: next });
  // Remove replaced image files so the bucket/folder does not grow forever.
  for (const key of ['logoPath', 'signaturePath', 'stampPath'] as const) {
    const oldFile = existing[key];
    if (oldFile && next[key] !== undefined && next[key] !== oldFile) {
      await deleteUpload(oldFile);
    }
  }
  return updated;
}
