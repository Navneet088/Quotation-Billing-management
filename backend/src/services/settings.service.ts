import { DocType } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface AppSettingsPayload {
  currency: string;
  gstEnabled: boolean;
  theme: string;
  decimalPrecision: number;
  invoiceFooter: string | null;
  useFinancialYear: boolean;
  fyStartMonth: number;
  prefixes: Partial<Record<DocType, string>>;
  autoBackup: boolean;
  backupFrequency: string | null;
  aiApiKey: string | null;
  aiBaseUrl: string | null;
  aiModel: string | null;
  aiLanguage: string;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpSecure: boolean;
  smtpUser: string | null;
  smtpPass: string | null;
  smtpFromName: string | null;
  smtpFromEmail: string | null;
}

/** Settings live in PostgreSQL (single row, created lazily). */
export async function getSettings() {
  const settings = await prisma.appSettings.findFirst();
  if (settings) return settings;
  return prisma.appSettings.create({ data: {} });
}

export type AppSettingsRow = Awaited<ReturnType<typeof getSettings>>;

/**
 * API shape for the settings screen: the AI key never leaves the server, so it
 * is replaced by a boolean flag. An empty string means "clear the saved key".
 */
export function publicSettings(settings: AppSettingsRow) {
  const { aiApiKey, smtpPass, ...rest } = settings;
  return { ...rest, aiKeySet: Boolean(aiApiKey), smtpPassSet: Boolean(smtpPass) };
}

export async function updateSettings(input: Partial<AppSettingsPayload>) {
  await getSettings(); // ensure the row exists
  return prisma.appSettings.updateMany({
    data: {
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.gstEnabled !== undefined ? { gstEnabled: input.gstEnabled } : {}),
      ...(input.theme !== undefined ? { theme: input.theme } : {}),
      ...(input.decimalPrecision !== undefined ? { decimalPrecision: input.decimalPrecision } : {}),
      ...(input.invoiceFooter !== undefined ? { invoiceFooter: input.invoiceFooter } : {}),
      ...(input.useFinancialYear !== undefined ? { useFinancialYear: input.useFinancialYear } : {}),
      ...(input.fyStartMonth !== undefined ? { fyStartMonth: input.fyStartMonth } : {}),
      ...(input.prefixes !== undefined ? { prefixes: input.prefixes } : {}),
      ...(input.autoBackup !== undefined ? { autoBackup: input.autoBackup } : {}),
      ...(input.backupFrequency !== undefined ? { backupFrequency: input.backupFrequency } : {}),
      ...(input.aiApiKey !== undefined ? { aiApiKey: input.aiApiKey || null } : {}),
      ...(input.aiBaseUrl !== undefined ? { aiBaseUrl: input.aiBaseUrl || null } : {}),
      ...(input.aiModel !== undefined ? { aiModel: input.aiModel || null } : {}),
      ...(input.aiLanguage !== undefined ? { aiLanguage: input.aiLanguage } : {}),
      ...(input.smtpHost !== undefined ? { smtpHost: input.smtpHost || null } : {}),
      ...(input.smtpPort !== undefined ? { smtpPort: input.smtpPort || null } : {}),
      ...(input.smtpSecure !== undefined ? { smtpSecure: input.smtpSecure } : {}),
      ...(input.smtpUser !== undefined ? { smtpUser: input.smtpUser || null } : {}),
      ...(input.smtpPass !== undefined ? { smtpPass: input.smtpPass || null } : {}),
      ...(input.smtpFromName !== undefined ? { smtpFromName: input.smtpFromName || null } : {}),
      ...(input.smtpFromEmail !== undefined ? { smtpFromEmail: input.smtpFromEmail || null } : {}),
    },
  });
}
