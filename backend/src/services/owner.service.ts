import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { HttpError, badRequest, notFound } from '../utils/http';

/**
 * The single owner account. Credentials live in AppSettings (settable from
 * the UI); env vars remain the bootstrap fallback for fresh deployments.
 */
function ownerEmail(settings: { ownerEmail: string | null }) {
  return settings.ownerEmail ?? env.OWNER_EMAIL ?? null;
}

function ownerHash(settings: { ownerPasswordHash: string | null }) {
  return settings.ownerPasswordHash ?? env.OWNER_PASSWORD_HASH ?? null;
}

/** Login check used by /auth/login — returns true when credentials match. */
export async function verifyOwnerCredentials(email: string, password: string) {
  const settings = (await prisma.appSettings.findFirst()) ?? { ownerEmail: null, ownerPasswordHash: null };
  const expectedEmail = ownerEmail(settings);
  const expectedHash = ownerHash(settings);
  if (!expectedEmail || !expectedHash) return false;
  return email.toLowerCase() === expectedEmail.toLowerCase() && bcrypt.compare(password, expectedHash);
}

export async function getOwnerProfile() {
  const settings = await prisma.appSettings.findFirst();
  if (!settings) throw notFound('Owner account');
  return { email: ownerEmail(settings) ?? '' };
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

export async function changeOwnerPassword(currentPassword: string, newPassword: string) {
  const settings = await prisma.appSettings.findFirst();
  if (!settings) throw notFound('Owner account');
  const hash = ownerHash(settings);
  // Only enforce the current password when a credential already exists (first
  // boot via env without a known plaintext still allows setting one).
  if (hash && !(await bcrypt.compare(currentPassword, hash))) {
    throw new HttpError(401, 'Current password is incorrect');
  }
  if (newPassword === currentPassword) throw badRequest('New password must be different from the current one');
  const newHash = await bcrypt.hash(newPassword, 10);
  await prisma.appSettings.update({
    where: { id: settings.id },
    data: { ownerPasswordHash: newHash },
  });
  return { changed: true };
}

const changeEmailSchema = z.object({
  currentPassword: z.string().min(1),
  newEmail: z.string().email(),
});

export async function changeOwnerEmail(currentPassword: string, newEmail: string) {
  const settings = await prisma.appSettings.findFirst();
  if (!settings) throw notFound('Owner account');
  const hash = ownerHash(settings);
  if (hash && !(await bcrypt.compare(currentPassword, hash))) {
    throw new HttpError(401, 'Current password is incorrect');
  }
  await prisma.appSettings.update({
    where: { id: settings.id },
    data: { ownerEmail: newEmail.toLowerCase() },
  });
  return { email: newEmail.toLowerCase(), changed: true };
}
