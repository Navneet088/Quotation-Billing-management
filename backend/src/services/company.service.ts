import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { deleteUpload } from './storage.service';

export async function getProfile() {
  let profile = await prisma.companyProfile.findFirst();
  if (!profile) {
    profile = await prisma.companyProfile.create({ data: { name: '' } });
  }
  return profile;
}

export interface UpdateCompanyData extends Prisma.CompanyProfileUncheckedUpdateInput {
  logoPath?: string | null;
  signaturePath?: string | null;
}

export async function updateProfile(data: UpdateCompanyData) {
  const existing = await getProfile();
  const updated = await prisma.companyProfile.update({ where: { id: existing.id }, data });
  // Remove replaced image files so the bucket/folder does not grow forever.
  for (const key of ['logoPath', 'signaturePath'] as const) {
    const oldFile = existing[key];
    if (oldFile && data[key] !== undefined && data[key] !== oldFile) {
      await deleteUpload(oldFile);
    }
  }
  return updated;
}
