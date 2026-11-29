import { Request } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

interface AuditInput {
  action: string;
  entity: string;
  entityId?: string;
  summary?: string;
  before?: unknown;
  after?: unknown;
  req?: Request;
}

/** Best-effort audit trail: a logging failure must never break the business operation. */
export async function audit({ action, entity, entityId, summary, before, after, req }: AuditInput) {
  try {
    await prisma.auditLog.create({
      data: {
        action,
        entity,
        entityId,
        summary,
        before: before as Prisma.InputJsonValue | undefined,
        after: after as Prisma.InputJsonValue | undefined,
        ip: req?.ip,
        userAgent: req?.headers['user-agent']?.slice(0, 255),
      },
    });
  } catch (e) {
    console.error('audit log failed', e);
  }
}
