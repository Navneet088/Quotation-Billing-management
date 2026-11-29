import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { removeUpload } from '../middleware/upload';
import { CompanyInput, SettingsInput } from '../validators/company.validator';

export type ImageKind = 'logoPath' | 'signaturePath';

export const getCompany = () => prisma.companyProfile.findFirst();

/** GSTIN's first two digits are the state code, so derive it when it isn't supplied. */
function withStateCode(data: CompanyInput): CompanyInput {
  if (!data.stateCode && data.gstin) return { ...data, stateCode: data.gstin.slice(0, 2) };
  return data;
}

export async function saveCompany(input: CompanyInput) {
  const data = withStateCode(input) as Prisma.CompanyProfileUncheckedCreateInput;
  const existing = await prisma.companyProfile.findFirst();
  if (existing) return prisma.companyProfile.update({ where: { id: existing.id }, data });
  return prisma.companyProfile.create({ data });
}

/** Replaces the stored logo/signature and deletes the previous file. */
export async function setCompanyImage(kind: ImageKind, relPath: string | null) {
  const existing = await prisma.companyProfile.findFirst();
  if (!existing) {
    removeUpload(relPath);
    return null; // route turns this into a 409: profile must be saved first
  }
  const updated = await prisma.companyProfile.update({ where: { id: existing.id }, data: { [kind]: relPath } });
  removeUpload(existing[kind]);
  return updated;
}

export async function getSettings() {
  const existing = await prisma.appSettings.findFirst();
  return existing ?? prisma.appSettings.create({ data: {} });
}

export async function saveSettings(input: SettingsInput) {
  const current = await getSettings();
  return prisma.appSettings.update({ where: { id: current.id }, data: input as Prisma.AppSettingsUpdateInput });
}
