import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes, randomInt } from 'crypto';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { HttpError, badRequest } from '../utils/http';
import { verifyOwnerCredentials } from './owner.service';
import { notify } from './notification.service';
import { decryptField, maskAccountNumber } from './crypto.service';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../config/tenant';

export { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID };

const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const MOBILE_TOKEN_TTL_MS = 10 * 60 * 1000;

const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');

function signToken(user: { id: string; email: string; tokenVersion: number }, businessId: string) {
  return jwt.sign(
    { sub: user.id, email: user.email, businessId, tv: user.tokenVersion },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN } as jwt.SignOptions,
  );
}

async function createAuthToken(userId: string, type: string, ttlMs: number, raw?: string) {
  const value = raw ?? randomBytes(32).toString('hex');
  await prisma.authToken.create({
    data: { userId, type, tokenHash: hashToken(value), expiresAt: new Date(Date.now() + ttlMs) },
  });
  return value;
}

/** Single-owner bootstrap: migration creates these, but fresh databases may not. */
export async function ensureDefaultAuth() {
  let user = await prisma.user.findUnique({ where: { id: DEFAULT_USER_ID } });
  if (!user) {
    const settings = await prisma.appSettings.findFirst();
    const company = await prisma.companyProfile.findFirst();
    user = await prisma.user.create({
      data: {
        id: DEFAULT_USER_ID,
        fullName: company?.name || 'Business Owner',
        email: (settings?.ownerEmail ?? env.OWNER_EMAIL ?? 'owner@example.com').toLowerCase(),
        passwordHash: settings?.ownerPasswordHash ?? env.OWNER_PASSWORD_HASH ?? '!',
        emailVerifiedAt: new Date(),
      },
    });
  }
  let business = await prisma.business.findUnique({ where: { userId: user.id } });
  if (!business) {
    const company = await prisma.companyProfile.findFirst();
    business = await prisma.business.create({
      data: {
        id: DEFAULT_BUSINESS_ID,
        userId: user.id,
        name: company?.name ?? 'My Business',
        logoPath: company?.logoPath,
        signaturePath: company?.signaturePath,
        gstin: company?.gstin,
        pan: company?.pan,
        addressLine1: company?.address,
        city: company?.city,
        state: company?.state,
        stateCode: company?.stateCode,
        pincode: company?.pincode,
        mobile: company?.mobile,
        email: company?.email,
        website: company?.website,
        gstRegistered: Boolean(company?.gstin),
        gstState: company?.state,
        registrationType: company?.gstin ? 'REGULAR' : 'UNREGISTERED',
        bankName: company?.bankName,
        accountNumber: company?.accountNumber,
        ifsc: company?.ifsc,
        upiId: company?.upiId,
        defaultTerms: company?.termsConditions,
      },
    });
  }
  return { user, business };
}

export interface RegisterInput {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  termsAccepted: boolean;
  language?: string;
}

export async function register(input: RegisterInput) {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new HttpError(409, 'An account with this email already exists');

  const passwordHash = await bcrypt.hash(input.password, 10);
  const user = await prisma.user.create({
    data: {
      fullName: input.fullName.trim(),
      email,
      mobile: input.mobile.trim(),
      passwordHash,
      language: input.language === 'HI' ? 'HI' : 'EN',
    },
  });
  const business = await prisma.business.create({
    data: {
      userId: user.id,
      name: '',
      email,
      mobile: input.mobile.trim(),
      contactPerson: input.fullName.trim(),
      gstRegistered: false,
      registrationType: 'UNREGISTERED',
    },
  });

  const verifyToken = await createAuthToken(user.id, 'EMAIL_VERIFY', EMAIL_TOKEN_TTL_MS);
  const mobileCode = String(randomInt(100000, 1000000));
  await createAuthToken(user.id, 'MOBILE_VERIFY', MOBILE_TOKEN_TTL_MS, mobileCode);

  await notify({
    businessId: business.id,
    title: 'Welcome to Quotation Studio',
    message: 'Verify your email and mobile, then complete your business profile to get started.',
    type: 'SYSTEM',
  });

  // In production an email/SMS provider should send these values. In development
  // we return them so the complete flow can be tested without external services.
  const dev = env.NODE_ENV !== 'production';
  return {
    user: { id: user.id, fullName: user.fullName, email: user.email, mobile: user.mobile },
    business,
    token: signToken(user, business.id),
    verificationRequired: true,
    ...(dev ? { devEmailToken: verifyToken, devMobileCode: mobileCode } : {}),
  };
}

export async function login(emailInput: string, password: string) {
  const email = emailInput.trim().toLowerCase();
  let user = await prisma.user.findUnique({ where: { email } });

  let ok = Boolean(user && (await bcrypt.compare(password, user.passwordHash)));
  if (!ok) {
    // Backwards compatibility with the old owner credential stored in AppSettings.
    const ownerOk = await verifyOwnerCredentials(email, password);
    if (ownerOk) {
      const fallback = await ensureDefaultAuth();
      user = fallback.user;
      ok = true;
    }
  }
  if (!user || !ok) throw new HttpError(401, 'Invalid email or password');
  if (user.status !== 'ACTIVE') throw new HttpError(403, 'This account has been disabled');

  const business = await prisma.business.findUnique({ where: { userId: user.id } });
  if (!business) throw new HttpError(409, 'Business profile is missing. Please contact support.');

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return {
    token: signToken(user, business.id),
    authEnabled: env.AUTH_ENABLED,
    user: { id: user.id, fullName: user.fullName, email: user.email, mobile: user.mobile, language: user.language },
    business: { id: business.id, name: business.name },
    hasBusinessProfile: business.name.trim().length > 0,
  };
}

export async function getMe(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { business: true },
  });
  if (!user) throw new HttpError(401, 'Account not found');
  return {
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      mobile: user.mobile,
      language: user.language,
      emailVerified: Boolean(user.emailVerifiedAt),
      mobileVerified: Boolean(user.mobileVerifiedAt),
      status: user.status,
    },
    // Never return the encrypted bank value; the masked form is enough here.
    business: user.business
      ? {
          ...user.business,
          accountNumber: maskAccountNumber(decryptField(user.business.accountNumber)),
        }
      : null,
    hasBusinessProfile: Boolean(user.business?.name?.trim()),
  };
}

export async function verifyEmail(token: string) {
  const row = await prisma.authToken.findFirst({
    where: { tokenHash: hashToken(token), type: 'EMAIL_VERIFY', usedAt: null, expiresAt: { gt: new Date() } },
  });
  if (!row) throw badRequest('Verification link is invalid or has expired');
  await prisma.$transaction([
    prisma.authToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    prisma.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } }),
  ]);
  return { verified: true };
}

export async function verifyMobile(emailInput: string, code: string) {
  const email = emailInput.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw badRequest('Account not found');
  const row = await prisma.authToken.findFirst({
    where: {
      userId: user.id, type: 'MOBILE_VERIFY', tokenHash: hashToken(code.trim()),
      usedAt: null, expiresAt: { gt: new Date() },
    },
  });
  if (!row) throw badRequest('Mobile OTP is invalid or has expired');
  await prisma.$transaction([
    prisma.authToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    prisma.user.update({ where: { id: user.id }, data: { mobileVerifiedAt: new Date() } }),
  ]);
  return { verified: true };
}

export async function resendVerification(emailInput: string) {
  const email = emailInput.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw badRequest('Account not found');
  const verifyToken = await createAuthToken(user.id, 'EMAIL_VERIFY', EMAIL_TOKEN_TTL_MS);
  const mobileCode = String(randomInt(100000, 1000000));
  await createAuthToken(user.id, 'MOBILE_VERIFY', MOBILE_TOKEN_TTL_MS, mobileCode);
  const dev = env.NODE_ENV !== 'production';
  return { sent: true, ...(dev ? { devEmailToken: verifyToken, devMobileCode: mobileCode } : {}) };
}

export async function requestPasswordReset(emailInput: string) {
  const email = emailInput.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  // Always return the same shape so the endpoint cannot be used to enumerate accounts.
  if (!user) return { sent: true } as Record<string, unknown>;
  const token = await createAuthToken(user.id, 'PASSWORD_RESET', RESET_TOKEN_TTL_MS);
  const dev = env.NODE_ENV !== 'production';
  return { sent: true, ...(dev ? { devResetToken: token } : {}) };
}

export async function resetPassword(token: string, password: string) {
  const row = await prisma.authToken.findFirst({
    where: { tokenHash: hashToken(token), type: 'PASSWORD_RESET', usedAt: null, expiresAt: { gt: new Date() } },
  });
  if (!row) throw badRequest('Reset link is invalid or has expired');
  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.$transaction([
    prisma.authToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    prisma.user.update({ where: { id: row.userId }, data: { passwordHash, tokenVersion: { increment: 1 } } }),
  ]);
  return { reset: true };
}

export async function logout(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
  return { loggedOut: true };
}

/**
 * Owner data export (GDPR/DPDP-style portability). Returns the complete V1
 * workspace — profile, clients, catalogue, quotations with items and revisions,
 * and PDF templates — as one JSON document.
 */
export async function exportAccount(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, fullName: true, email: true, mobile: true, language: true, createdAt: true },
  });
  if (!user) throw new HttpError(401, 'Account not found');
  const business = await prisma.business.findUnique({
    where: { userId },
    include: {
      customers: { where: { deletedAt: null } },
      products: { where: { deletedAt: null } },
      quotations: {
        where: { deletedAt: null },
        include: { items: true, charges: true, revisions: true },
        orderBy: { createdAt: 'asc' },
      },
      templates: true,
      categories: true,
    },
  });
  return {
    exportedAt: new Date().toISOString(),
    format: 'quotebill-export-v1',
    user,
    business: business
      ? { ...business, accountNumber: decryptField(business.accountNumber) }
      : null,
  };
}

/**
 * Closes the owner account. Login is disabled immediately and the session is
 * revoked. Business documents are retained (with no active login) for the
 * statutory retention period, matching the policy in the owner guide.
 */
export async function deactivateAccount(userId: string, password: string, confirmation: string) {
  if (confirmation !== 'DELETE') throw badRequest('Type DELETE to confirm account closure');
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(401, 'Account not found');
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) throw new HttpError(401, 'Password is incorrect');
  await prisma.user.update({
    where: { id: user.id },
    data: {
      status: 'DISABLED',
      tokenVersion: { increment: 1 },
      fullName: 'Closed account',
      mobile: null,
    },
  });
  return { closed: true };
}

export async function updateAccount(
  userId: string,
  input: { fullName?: string; email?: string; mobile?: string; language?: string; currentPassword?: string; newPassword?: string },
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(401, 'Account not found');

  const data: Record<string, unknown> = {};
  if (input.fullName?.trim()) data.fullName = input.fullName.trim();
  if (input.mobile !== undefined) data.mobile = input.mobile.trim() || null;
  if (input.language) data.language = input.language === 'HI' ? 'HI' : 'EN';
  if (input.email && input.email.toLowerCase() !== user.email) {
    const email = input.email.trim().toLowerCase();
    const taken = await prisma.user.findUnique({ where: { email } });
    if (taken) throw new HttpError(409, 'That email is already in use');
    data.email = email;
    // A changed email must be verified again.
    data.emailVerifiedAt = null;
  }
  if (input.newPassword) {
    if (!input.currentPassword) throw badRequest('Current password is required');
    const ok = await bcrypt.compare(input.currentPassword, user.passwordHash);
    if (!ok) throw new HttpError(401, 'Current password is incorrect');
    data.passwordHash = await bcrypt.hash(input.newPassword, 10);
    data.tokenVersion = { increment: 1 };
  }
  const updated = await prisma.user.update({ where: { id: user.id }, data });
  return getMe(updated.id);
}
