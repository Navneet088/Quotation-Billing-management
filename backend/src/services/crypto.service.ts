import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';
import { env } from '../config/env';

const PREFIX = 'enc:v1:';

/**
 * Field-level AES-256-GCM encryption for sensitive bank data.
 *
 * The key is derived from FIELD_ENCRYPTION_KEY when provided, otherwise from
 * JWT_SECRET so existing deployments need no new configuration. Values written
 * before this module existed stay readable (they have no prefix) and are
 * encrypted the next time the profile is saved.
 */
function key(): Buffer {
  return scryptSync(env.FIELD_ENCRYPTION_KEY || env.JWT_SECRET, 'quotebill-field-v1', 32);
}

export function encryptField(value: string | null | undefined): string | null {
  const plain = (value ?? '').trim();
  if (!plain) return null;
  if (plain.startsWith(PREFIX)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptField(value: string | null | undefined): string | null {
  const stored = (value ?? '').trim();
  if (!stored) return null;
  if (!stored.startsWith(PREFIX)) return stored; // legacy plaintext row
  try {
    const [ivB64, tagB64, dataB64] = stored.slice(PREFIX.length).split(':');
    if (!ivB64 || !tagB64 || !dataB64) return stored;
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    // Never crash a page because one stored value cannot be decrypted.
    return null;
  }
}

/** Display form that keeps only the last four digits visible. */
export function maskAccountNumber(value: string | null | undefined): string | null {
  const plain = (value ?? '').trim();
  if (!plain) return null;
  if (/[*•]/.test(plain)) return plain;
  if (plain.length <= 4) return '•'.repeat(plain.length);
  return `${'•'.repeat(Math.min(plain.length - 4, 12))}${plain.slice(-4)}`;
}
