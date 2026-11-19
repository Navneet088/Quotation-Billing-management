import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/http';
import { validateBody } from '../middleware/validate';
import {
  optionalEmail,
  optionalGstin,
  optionalIfsc,
  optionalMobile,
  optionalPan,
  optionalPincode,
  optionalStateCode,
  optionalText,
  optionalUpiId,
} from '../utils/validators';
import { getProfile, updateProfile } from '../services/company.service';
import { storeUpload } from '../services/storage.service';
import { imageUpload } from '../config/upload';
import { recordAudit } from '../services/audit.service';
import { HttpError } from '../utils/http';

const router = Router();

const companySchema = z.object({
  name: z.string().trim().min(1, 'Company name is required'),
  gstin: optionalGstin,
  pan: optionalPan,
  address: optionalText,
  state: optionalText,
  city: optionalText,
  pincode: optionalPincode,
  stateCode: optionalStateCode,
  mobile: optionalMobile,
  email: optionalEmail,
  website: optionalText,
  bankName: optionalText,
  accountHolder: optionalText,
  accountNumber: optionalText,
  ifsc: optionalIfsc,
  upiId: optionalUpiId,
  termsConditions: optionalText,
});

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(await getProfile());
  }),
);

router.put(
  '/',
  validateBody(companySchema),
  asyncHandler(async (req, res) => {
    const profile = await updateProfile(req.body);
    recordAudit({ action: 'UPDATE', entity: 'CompanyProfile', entityId: profile.id, summary: `Updated company profile ${profile.name}`, req });
    res.json(profile);
  }),
);

router.post(
  '/logo',
  imageUpload.single('logo'),
  asyncHandler(async (req, res) => {
    if (req.file && req.file.size === 0) throw new HttpError(400, 'Empty file');
    if (!req.file) throw new HttpError(400, "Missing 'logo' file");
    const logoPath = await storeUpload(req.file);
    const profile = await updateProfile({ logoPath });
    recordAudit({ action: 'UPDATE', entity: 'CompanyProfile', entityId: profile.id, summary: 'Uploaded company logo', req });
    res.json({ logoPath });
  }),
);

router.post(
  '/signature',
  imageUpload.single('signature'),
  asyncHandler(async (req, res) => {
    if (req.file && req.file.size === 0) throw new HttpError(400, 'Empty file');
    if (!req.file) throw new HttpError(400, "Missing 'signature' file");
    const signaturePath = await storeUpload(req.file);
    const profile = await updateProfile({ signaturePath });
    recordAudit({ action: 'UPDATE', entity: 'CompanyProfile', entityId: profile.id, summary: 'Uploaded authorized signature', req });
    res.json({ signaturePath });
  }),
);

export default router;
