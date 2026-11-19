import type { IncomingMessage, ServerResponse } from 'http';
import { createApp } from './app';

/**
 * Vercel serverless entry point.
 *
 * The whole Express app is mounted on one function; `vercel.json` rewrites
 * `/api/*` and `/uploads/*` here. The app is created lazily so a cold start
 * only pays for it when a request actually arrives.
 *
 * Vercel may parse JSON bodies before the function runs and hand us `req.body`
 * with the stream already consumed, so mark it as parsed to stop Express's
 * body-parser from reading an empty stream (multipart uploads are untouched and
 * still stream into multer).
 */
type ServerlessRequest = IncomingMessage & { body?: unknown; _body?: boolean };

let app: ReturnType<typeof createApp> | undefined;

export default function handler(req: ServerlessRequest, res: ServerResponse) {
  if (!app) app = createApp();

  const contentType = String(req.headers['content-type'] ?? '');
  const parsedByPlatform =
    req.body !== undefined &&
    (contentType.includes('application/json') || contentType.includes('application/x-www-form-urlencoded'));
  if (parsedByPlatform) req._body = true;

  return (app as unknown as (request: IncomingMessage, response: ServerResponse) => void)(req, res);
}
