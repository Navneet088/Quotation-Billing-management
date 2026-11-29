import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { asyncHandler, conflict, HttpError, badRequest } from '../utils/http';
import { validateBody } from '../middleware/validate';
import { hasImageSignature, imageUploader } from '../middleware/upload';
import { companySchema, settingsSchema } from '../validators/company.validator';
import * as svc from '../services/company.service';
import { audit } from '../services/audit.service';

export const companyRouter = Router();
export const settingsRouter = Router();

const upload = imageUploader('company');

companyRouter.get('/', asyncHandler(async (_req, res) => res.json(await svc.getCompany())));

companyRouter.put(
  '/',
  validateBody(companySchema),
  asyncHandler(async (req, res) => {
    const saved = await svc.saveCompany(req.body);
    await audit({ action: 'UPDATE', entity: 'CompanyProfile', entityId: saved.id, summary: `Company profile saved (${saved.name})`, req });
    res.json(saved);
  }),
);

function parseKind(kind: string): svc.ImageKind {
  if (kind === 'logo') return 'logoPath';
  if (kind === 'signature') return 'signaturePath';
  throw badRequest('Image kind must be "logo" or "signature"');
}

companyRouter.post(
  '/image/:kind',
  (req, _res, next) => {
    try { parseKind(req.params.kind); next(); } catch (e) { next(e); }
  },
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw badRequest('No file uploaded (field name must be "file")');
    if (!hasImageSignature(file.path)) {
      fs.rmSync(file.path, { force: true });
      throw new HttpError(400, 'File content is not a valid PNG, JPEG or WebP image');
    }
    const kind = parseKind(req.params.kind);
    const rel = path.posix.join('company', file.filename);
    const updated = await svc.setCompanyImage(kind, rel);
    if (!updated) throw conflict('Save the company profile before uploading images');
    await audit({ action: 'UPDATE', entity: 'CompanyProfile', entityId: updated.id, summary: `Uploaded ${req.params.kind}`, req });
    res.json(updated);
  }),
);

companyRouter.delete(
  '/image/:kind',
  asyncHandler(async (req, res) => {
    const updated = await svc.setCompanyImage(parseKind(req.params.kind), null);
    if (!updated) throw conflict('Company profile has not been created yet');
    await audit({ action: 'UPDATE', entity: 'CompanyProfile', entityId: updated.id, summary: `Removed ${req.params.kind}`, req });
    res.json(updated);
  }),
);

settingsRouter.get('/', asyncHandler(async (_req, res) => res.json(await svc.getSettings())));

settingsRouter.put(
  '/',
  validateBody(settingsSchema),
  asyncHandler(async (req, res) => {
    const saved = await svc.saveSettings(req.body);
    await audit({ action: 'UPDATE', entity: 'AppSettings', entityId: saved.id, summary: 'Settings updated', req });
    res.json(saved);
  }),
);
