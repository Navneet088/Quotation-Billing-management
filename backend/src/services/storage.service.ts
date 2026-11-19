import path from 'path';
import { randomUUID } from 'crypto';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import { env } from '../config/env';

/**
 * Uploaded files (logos, signatures, product images, expense bills) go through
 * this module so the same code works on one laptop or several:
 *
 *  - local    → files live in UPLOAD_DIR (default; Docker volume)
 *  - supabase → files live in a Supabase Storage bucket, so every machine that
 *               points at the same project sees identical files
 *
 * The Supabase branch talks to the Storage REST API directly (no SDK), which
 * keeps the backend dependency graph unchanged.
 */
export type StorageBackend = 'local' | 'supabase';

/** Absolute path of the local upload directory (used by the local backend only). */
export const uploadDir = path.resolve(env.UPLOAD_DIR);

const REQUEST_TIMEOUT_MS = 20_000;

const EXT_BY_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
};

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
};

export function storageBackend(): StorageBackend {
  return env.SUPABASE_URL && supabaseKey() ? 'supabase' : 'local';
}

/** New Supabase projects issue `sb_secret_...` keys; older ones use a service_role JWT. */
export function supabaseKey(): string | undefined {
  return env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY;
}

export function storageBackendLabel(): string {
  return storageBackend() === 'supabase' ? `supabase:${env.SUPABASE_STORAGE_BUCKET}` : 'local-disk';
}

/**
 * Keys are generated here, never taken from the client, so this is mainly a
 * defence-in-depth check for the `/uploads/:key` proxy.
 */
export function isSafeStorageKey(key: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(key) && !key.includes('..');
}

export function contentTypeForKey(key: string): string {
  return MIME_BY_EXT[path.extname(key).toLowerCase()] ?? 'application/octet-stream';
}

/** Generates a collision-free storage key that keeps the original extension. */
export function buildFileKey(originalName: string, mimetype?: string): string {
  const fromName = path.extname(originalName).toLowerCase();
  const safeExt = /^\.[a-z0-9]{1,8}$/.test(fromName)
    ? fromName
    : EXT_BY_MIME[mimetype ?? ''] ?? '';
  return `${randomUUID()}${safeExt}`;
}

function supabaseEndpoint(key?: string): string {
  const base = (env.SUPABASE_URL ?? '').replace(/\/+$/, '');
  const bucket = encodeURIComponent(env.SUPABASE_STORAGE_BUCKET);
  if (!key) return `${base}/storage/v1/object/${bucket}`;
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');
  return `${base}/storage/v1/object/${bucket}/${encodedKey}`;
}

function authHeaders(): Record<string, string> {
  const key = supabaseKey() ?? '';
  return {
    Authorization: `Bearer ${key}`,
    apikey: key,
  };
}

async function providerError(res: Response): Promise<string> {
  let detail = '';
  try {
    detail = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 160);
  } catch {
    /* ignore */
  }
  return `Supabase Storage returned ${res.status}${detail ? `: ${detail}` : ''}`;
}

/**
 * Persists an uploaded file and returns its storage key. Routes store the key
 * in PostgreSQL (logoPath, imagePath, attachmentPath…).
 */
export async function storeUpload(file: {
  buffer: Buffer;
  originalname: string;
  mimetype?: string;
}): Promise<string> {
  const key = buildFileKey(file.originalname, file.mimetype);

  if (storageBackend() === 'supabase') {
    const res = await fetch(supabaseEndpoint(key), {
      method: 'POST',
      headers: {
        ...authHeaders(),
        'Content-Type': file.mimetype || contentTypeForKey(key),
        'cache-control': '3600',
        'x-upsert': 'false',
      },
      // Node's fetch accepts a Buffer at runtime; the DOM BodyInit type does not
      // model Buffer, so bridge the type here.
      body: file.buffer as unknown as BodyInit,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(await providerError(res));
    return key;
  }

  await mkdir(uploadDir, { recursive: true });
  await writeFile(path.join(uploadDir, key), file.buffer);
  return key;
}

/** Reads a stored file into memory (PDF logo/signature embedding, downloads). */
export async function readUpload(key: string): Promise<Buffer> {
  if (!isSafeStorageKey(key)) throw new Error('Invalid storage key');

  if (storageBackend() === 'supabase') {
    const res = await fetch(supabaseEndpoint(key), {
      headers: authHeaders(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(await providerError(res));
    return Buffer.from(await res.arrayBuffer());
  }

  return readFile(path.join(uploadDir, key));
}

/** Best-effort delete; a missing file is not an error. */
export async function deleteUpload(key: string | null | undefined): Promise<void> {
  if (!key || !isSafeStorageKey(key)) return;

  try {
    if (storageBackend() === 'supabase') {
      const res = await fetch(supabaseEndpoint(), {
        method: 'DELETE',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: [key] }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) console.warn(await providerError(res));
      return;
    }
    await unlink(path.join(uploadDir, key));
  } catch {
    /* already gone or provider hiccup — nothing to clean up */
  }
}
