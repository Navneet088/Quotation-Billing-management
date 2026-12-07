import type { Request } from 'express';
import { DocType, NotificationType } from '@prisma/client';
import { prisma } from '../config/prisma';
import { expireQuotations } from './quotation.service';

export interface NotifyInput {
  title: string;
  message?: string | null;
  type?: NotificationType;
  refType?: DocType;
  refId?: string;
  req?: Request;
  businessId?: string;
}

/**
 * Creates an in-app notification. Failures are logged but never fail the
 * business action that triggered them.
 */
export async function notify(input: NotifyInput) {
  try {
    const businessId = input.businessId ?? input.req?.auth?.businessId;
    return await prisma.notification.create({
      data: {
        businessId: businessId ?? null,
        type: input.type ?? 'SYSTEM',
        title: input.title,
        message: input.message ?? null,
        refType: input.refType ?? null,
        refId: input.refId ?? null,
      },
    });
  } catch (err) {
    console.warn('Could not create notification:', (err as Error).message);
    return null;
  }
}

/** Quotation-expiry reminder scan used by the notifications screen. */
export async function refreshQuotationExpiry(businessId: string) {
  // First flip anything already past its validity date, then warn about the
  // quotations that will expire within the next seven days.
  await expireQuotations(businessId);
  const soon = new Date();
  soon.setDate(soon.getDate() + 7);
  const expiring = await prisma.quotation.findMany({
    where: {
      businessId,
      deletedAt: null,
      status: 'SENT',
      validUntil: { not: null, gt: new Date(), lte: soon },
    },
    select: { id: true, number: true, validUntil: true },
    take: 50,
  });
  for (const q of expiring) {
    const existing = await prisma.notification.findFirst({
      where: { businessId, refId: q.id, type: 'QUOTATION_EXPIRY' },
    });
    if (existing) continue;
    await notify({
      businessId,
      type: 'QUOTATION_EXPIRY',
      title: `Quotation ${q.number} expires soon`,
      message: q.validUntil ? `Valid until ${q.validUntil.toLocaleDateString('en-IN')}.` : null,
      refType: 'QUOTATION',
      refId: q.id,
    });
  }
  return expiring.length;
}
