import multer from 'multer';
import { env } from './env';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/**
 * Files are buffered in memory, then written by storage.service — either to
 * the local uploads folder or to Supabase Storage. One code path, so moving
 * between a single laptop and a shared-Supabase setup needs no route changes.
 */
const storage = multer.memoryStorage();

export const imageUpload = multer({
  storage,
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!IMAGE_TYPES.includes(file.mimetype)) {
      cb(new Error('Only PNG, JPEG, WEBP or GIF images are allowed'));
      return;
    }
    cb(null, true);
  },
});

const DOC_TYPES = [...IMAGE_TYPES, 'application/pdf'];

/** Expense bills and other attachments: images or PDFs. */
export const documentUpload = multer({
  storage,
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!DOC_TYPES.includes(file.mimetype)) {
      cb(new Error('Only PNG, JPEG, WEBP, GIF or PDF files are allowed'));
      return;
    }
    cb(null, true);
  },
});
