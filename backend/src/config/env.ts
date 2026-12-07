import 'dotenv/config';
import { z } from 'zod';

/** Compose/Supabase UIs often hand back empty strings — treat those as unset. */
const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  AUTH_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  JWT_SECRET: z.string().min(16).default('dev-only-secret-change-me-please'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  // Session cookie hardening. SameSite=lax works when the SPA and API share a
  // site (including different localhost ports). Set COOKIE_SAME_SITE=none and
  // COOKIE_SECURE=true when the API lives on a different site.
  COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_DOMAIN: z.string().optional(),
  // Optional dedicated key for encrypting bank account numbers at rest. When
  // absent, a key is derived from JWT_SECRET so no extra setup is required.
  FIELD_ENCRYPTION_KEY: z.string().optional(),
  OWNER_EMAIL: z.string().optional(),
  OWNER_PASSWORD_HASH: z.string().optional(),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().default(5),
  // Optional Supabase Storage: when URL + secret key are set, uploads are
  // stored in the bucket instead of the local disk, so several laptops share
  // the same logos, bills and PDFs. Both the new `sb_secret_...` keys and the
  // legacy service_role JWT are accepted.
  SUPABASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  SUPABASE_SECRET_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  SUPABASE_SERVICE_ROLE_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  SUPABASE_STORAGE_BUCKET: z.preprocess(emptyToUndefined, z.string().min(1).default('uploads')),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  // Optional AI assistant (OpenAI-compatible endpoint). Settings in the DB win.
  AI_API_KEY: z.string().optional(),
  AI_BASE_URL: z.string().optional(),
  AI_MODEL: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

if (env.NODE_ENV === 'production') {
  if (env.JWT_SECRET.startsWith('dev-only')) {
    console.error('JWT_SECRET must be set in production');
    process.exit(1);
  }
  if (!env.AUTH_ENABLED) {
    console.warn('WARNING: AUTH_ENABLED=false in production. Business data is exposed to anyone who can reach the API.');
  }
}
