import { Request } from 'express';
import { prisma } from '../config/prisma';

export interface AuditInput {
  action: string;
  entity: string;
  entityId?: string | null;
  summary?: string | null;
  req?: Request;
}

/** Fire-and-forget audit trail writer; never blocks or breaks the request on failure. */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        summary: input.summary ?? null,
        ip: input.req?.ip ?? null,
        userAgent: input.req?.headers['user-agent']?.slice(0, 255) ?? null,
      },
    });
  } catch (e) {
    console.error('audit write failed', e);
  }
}
