import { Prisma, QuotationTemplate } from '@prisma/client';
import { prisma } from '../config/prisma';
import { currentBusinessId } from '../config/tenant';
import { notFound } from '../utils/http';

export interface TemplateInput {
  name: string;
  description?: string | null;
  baseTemplate?: 'classic' | 'modern' | 'minimal';
  brandColor?: string;
  logoPosition?: 'left' | 'center' | 'right';
  showGst?: boolean;
  showBank?: boolean;
  showSignature?: boolean;
  showStamp?: boolean;
  showDescriptions?: boolean;
  showQr?: boolean;
  showWatermark?: boolean;
  watermarkText?: string | null;
  footerText?: string | null;
  isActive?: boolean;
}

const BUILT_IN = ['classic', 'modern', 'minimal'] as const;

export function isBuiltInTemplate(key: string | null | undefined): boolean {
  return !key || (BUILT_IN as readonly string[]).includes(key);
}

export async function listTemplates(businessId = currentBusinessId()): Promise<QuotationTemplate[]> {
  return prisma.quotationTemplate.findMany({
    where: { businessId },
    orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
  });
}

export async function getTemplate(id: string, businessId = currentBusinessId()): Promise<QuotationTemplate> {
  const template = await prisma.quotationTemplate.findFirst({ where: { id, businessId } });
  if (!template) throw notFound('Template');
  return template;
}

function toData(input: TemplateInput): Prisma.QuotationTemplateUncheckedUpdateInput {
  return {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.baseTemplate !== undefined ? { baseTemplate: input.baseTemplate } : {}),
    ...(input.brandColor !== undefined ? { brandColor: input.brandColor } : {}),
    ...(input.logoPosition !== undefined ? { logoPosition: input.logoPosition } : {}),
    ...(input.showGst !== undefined ? { showGst: input.showGst } : {}),
    ...(input.showBank !== undefined ? { showBank: input.showBank } : {}),
    ...(input.showSignature !== undefined ? { showSignature: input.showSignature } : {}),
    ...(input.showStamp !== undefined ? { showStamp: input.showStamp } : {}),
    ...(input.showDescriptions !== undefined ? { showDescriptions: input.showDescriptions } : {}),
    ...(input.showQr !== undefined ? { showQr: input.showQr } : {}),
    ...(input.showWatermark !== undefined ? { showWatermark: input.showWatermark } : {}),
    ...(input.watermarkText !== undefined ? { watermarkText: input.watermarkText } : {}),
    ...(input.footerText !== undefined ? { footerText: input.footerText } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  };
}

export async function createTemplate(input: TemplateInput, businessId = currentBusinessId()): Promise<QuotationTemplate> {
  return prisma.quotationTemplate.create({
    data: {
      businessId,
      name: input.name,
      description: input.description ?? null,
      baseTemplate: input.baseTemplate ?? 'classic',
      brandColor: input.brandColor ?? '#2163D9',
      logoPosition: input.logoPosition ?? 'left',
      showGst: input.showGst ?? true,
      showBank: input.showBank ?? true,
      showSignature: input.showSignature ?? true,
      showStamp: input.showStamp ?? true,
      showDescriptions: input.showDescriptions ?? true,
      showQr: input.showQr ?? true,
      showWatermark: input.showWatermark ?? false,
      watermarkText: input.watermarkText ?? null,
      footerText: input.footerText ?? null,
      isActive: input.isActive ?? true,
    },
  });
}

export async function updateTemplate(id: string, input: TemplateInput, businessId = currentBusinessId()): Promise<QuotationTemplate> {
  const existing = await getTemplate(id, businessId);
  return prisma.quotationTemplate.update({ where: { id: existing.id }, data: toData(input) });
}

/** Archive instead of deleting so historical quotations keep rendering the same way. */
export async function archiveTemplate(id: string, businessId = currentBusinessId()): Promise<QuotationTemplate> {
  const existing = await getTemplate(id, businessId);
  return prisma.quotationTemplate.update({
    where: { id: existing.id },
    data: { isActive: false, isDefault: false },
  });
}

export async function setDefaultTemplate(id: string, businessId = currentBusinessId()): Promise<QuotationTemplate> {
  const existing = await getTemplate(id, businessId);
  return prisma.$transaction(async (tx) => {
    await tx.quotationTemplate.updateMany({ where: { businessId }, data: { isDefault: false } });
    return tx.quotationTemplate.update({ where: { id: existing.id }, data: { isDefault: true, isActive: true } });
  });
}

/**
 * Resolve a quotation's `template` value to the stored preset. Built-in keys
 * (or a missing preset) return null so the PDF falls back to its own styles.
 */
export async function resolveTemplate(
  templateKey: string | null | undefined,
  businessId = currentBusinessId(),
): Promise<QuotationTemplate | null> {
  if (isBuiltInTemplate(templateKey)) return null;
  return prisma.quotationTemplate.findFirst({
    where: { id: templateKey!, businessId, isActive: true },
  });
}

/** Business default preset, if one has been chosen. */
export async function defaultTemplate(businessId = currentBusinessId()): Promise<QuotationTemplate | null> {
  return prisma.quotationTemplate.findFirst({
    where: { businessId, isDefault: true, isActive: true },
  });
}
