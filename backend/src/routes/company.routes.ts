import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../utils/http';
import { validateBody } from '../middleware/validate';
import {
  optionalEmail, optionalGstin, optionalIfsc, optionalMobile, optionalPan,
  optionalPincode, optionalStateCode, optionalText, optionalUpiId,
} from '../utils/validators';
import { getProfile, updateProfile } from '../services/company.service';
import { storeUpload } from '../services/storage.service';
import { imageUpload } from '../config/upload';
import { recordAudit } from '../services/audit.service';
import { businessId } from '../middleware/auth';
import { notify } from '../services/notification.service';

const router = Router();

const companySchema = z.object({
  name: z.string().trim().min(1, 'Business name is required').max(200),
  businessType: optionalText,
  category: optionalText,
  description: optionalText,
  contactPerson: optionalText,
  email: optionalEmail,
  mobile: optionalMobile,
  alternateMobile: optionalMobile,
  website: optionalText,
  addressLine1: optionalText,
  addressLine2: optionalText,
  country: optionalText,
  city: optionalText,
  state: optionalText,
  stateCode: optionalStateCode,
  pincode: optionalPincode,
  gstRegistered: z.coerce.boolean().default(false),
  gstin: optionalGstin,
  pan: optionalPan,
  gstState: optionalText,
  registrationType: z.enum(['REGULAR', 'COMPOSITION', 'UNREGISTERED']).optional(),
  bankName: optionalText,
  accountHolder: optionalText,
  accountNumber: optionalText,
  ifsc: optionalIfsc,
  bankBranch: optionalText,
  upiId: optionalUpiId,
  signatoryName: optionalText,
  currency: z.string().trim().min(1).max(8).optional(),
  quotationPrefix: z.string().trim().min(1).max(10).optional(),
  quotationNumberFormat: z.enum(['YEAR', 'FY', 'PLAIN']).optional(),
  quotationNumberPadding: z.coerce.number().int().min(1).max(10).optional(),
  defaultValidityDays: z.coerce.number().int().min(0).max(365).optional(),
  defaultTaxMode: z.enum(['INTRA_STATE', 'INTER_STATE', 'NONE']).optional(),
  defaultTerms: optionalText,
  defaultNotes: optionalText,
  paymentTerms: optionalText,
  deliveryTimeline: optionalText,
  warranty: optionalText,
  thankYouMessage: optionalText,
  defaultPdfLanguage: z.enum(['EN', 'HI']).optional(),
  // Built-in key or a saved custom template id.
  defaultTemplate: z.string().trim().min(1).max(64).optional(),
  brandColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #2163D9').optional(),
  logoPosition: z.enum(['left', 'center', 'right']).optional(),
  showGst: z.coerce.boolean().optional(),
  showBank: z.coerce.boolean().optional(),
  showSignature: z.coerce.boolean().optional(),
  showStamp: z.coerce.boolean().optional(),
  showDescriptions: z.coerce.boolean().optional(),
  pdfFooter: optionalText,
  termsConditions: optionalText, // legacy field accepted from the old form
}).superRefine((value, ctx) => {
  if (value.gstRegistered && !value.gstin) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['gstin'], message: 'GSTIN is required when GST registration is enabled' });
  }
});

router.get('/', asyncHandler(async (req, res) => {
  res.json(await getProfile(businessId(req)));
}));

router.put(
  '/',
  validateBody(companySchema),
  asyncHandler(async (req, res) => {
    const { termsConditions, ...rest } = req.body as Record<string, unknown>;
    const profile = await updateProfile(businessId(req), {
      ...rest,
      ...(termsConditions !== undefined && rest.defaultTerms === undefined ? { defaultTerms: termsConditions } : {}),
    });
    recordAudit({ action: 'UPDATE', entity: 'Business', entityId: profile.id, summary: `Updated business profile ${profile.name}`, req });
    await notify({ title: 'Business profile updated', message: 'Your company details are up to date.', type: 'SYSTEM', req });
    // Return the decrypted view so the owner can keep editing the full number.
    res.json(await getProfile(businessId(req)));
  }),
);

router.post(
  '/logo',
  imageUpload.single('logo'),
  asyncHandler(async (req, res) => {
    if (req.file && req.file.size === 0) throw new HttpError(400, 'Empty file');
    if (!req.file) throw new HttpError(400, "Missing 'logo' file");
    const logoPath = await storeUpload(req.file);
    const profile = await updateProfile(businessId(req), { logoPath });
    recordAudit({ action: 'UPDATE', entity: 'Business', entityId: profile.id, summary: 'Uploaded company logo', req });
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
    const profile = await updateProfile(businessId(req), { signaturePath });
    recordAudit({ action: 'UPDATE', entity: 'Business', entityId: profile.id, summary: 'Uploaded authorized signature', req });
    res.json({ signaturePath });
  }),
);

router.post(
  '/stamp',
  imageUpload.single('stamp'),
  asyncHandler(async (req, res) => {
    if (req.file && req.file.size === 0) throw new HttpError(400, 'Empty file');
    if (!req.file) throw new HttpError(400, "Missing 'stamp' file");
    const stampPath = await storeUpload(req.file);
    const profile = await updateProfile(businessId(req), { stampPath });
    recordAudit({ action: 'UPDATE', entity: 'Business', entityId: profile.id, summary: 'Uploaded company stamp', req });
    res.json({ stampPath });
  }),
);

router.patch(
  '/defaults',
  validateBody(z.object({
    defaultTemplate: z.string().trim().min(1).max(64).optional(),
    defaultPdfLanguage: z.enum(['EN', 'HI']).optional(),
    defaultTaxMode: z.enum(['INTRA_STATE', 'INTER_STATE', 'NONE']).optional(),
  })),
  asyncHandler(async (req, res) => {
    const profile = await updateProfile(businessId(req), req.body);
    recordAudit({ action: 'UPDATE', entity: 'Business', entityId: profile.id, summary: 'Updated quotation/PDF defaults', req });
    res.json(profile);
  }),
);

export default router;
