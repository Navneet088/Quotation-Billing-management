import { Router } from 'express';
import { asyncHandler, badRequest, notFound } from '../utils/http';
import {
  exportBackup, listBackupHistory, recordBackupHistory, restoreBackup, type RestorePayload,
} from '../services/backup.service';
import { recordAudit } from '../services/audit.service';

const router = Router();

router.get(
  '/export',
  asyncHandler(async (_req, res) => {
    const backup = await exportBackup();
    const body = JSON.stringify(backup);
    const fileName = `backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    try {
      await recordBackupHistory(fileName, Buffer.byteLength(body), 'EXPORT', 'SUCCESS');
    } catch {
      // history is best-effort
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(body);
  }),
);

router.post(
  '/restore',
  asyncHandler(async (req, res) => {
    const contentType = String(req.headers['content-type'] ?? '');
    if (!contentType.includes('application/json')) throw badRequest('Send the backup file as application/json');
    const result = await restoreBackup(req.body as RestorePayload);
    recordAudit({ action: 'UPDATE', entity: 'Database', summary: 'Restored database from backup', req });
    res.json({ restored: true, counts: result.counts });
  }),
);

router.get(
  '/history',
  asyncHandler(async (_req, res) => {
    res.json(await listBackupHistory());
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Backup route'); }));

export default router;
