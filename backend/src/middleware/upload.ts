import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env';
import { HttpError } from '../utils/http';

const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

export const uploadRoot = path.resolve(env.UPLOAD_DIR);

function ensureDir(sub: string) {
  const dir = path.join(uploadRoot, sub);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Image uploader: whitelisted types, size cap, server-generated filenames (the client filename is never used). */
export function imageUploader(subfolder: string) {
  const dir = ensureDir(subfolder);
  return multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, dir),
      filename: (_req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + MIME_TO_EXT[file.mimetype]),
    }),
    limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!MIME_TO_EXT[file.mimetype]) return cb(new HttpError(400, 'Only PNG, JPEG or WebP images are allowed'));
      cb(null, true);
    },
  });
}

/** The declared mimetype is client-controlled, so confirm the file's real signature too. */
export function hasImageSignature(filePath: string): boolean {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(12);
    fs.readSync(fd, buf, 0, 12, 0);
    const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const jpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const webp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    return png || jpg || webp;
  } finally {
    fs.closeSync(fd);
  }
}

/** Delete a stored upload given its DB-relative path; ignores missing files and path escapes. */
export function removeUpload(relPath?: string | null) {
  if (!relPath) return;
  const full = path.resolve(uploadRoot, relPath);
  if (!full.startsWith(uploadRoot + path.sep)) return;
  fs.rm(full, { force: true }, () => undefined);
}
