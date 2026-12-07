import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ensureCsrfCookie, readCookie, requireCsrf } from '../utils/cookies';

/**
 * Route-level checks for the double-submit CSRF guard. These do not touch the
 * database: a tiny Express app sets the CSRF cookie and simulates how
 * requireAuth tags a request as cookie- or bearer-authenticated.
 */
function testApp() {
  const app = express();
  app.use(express.json());

  app.get('/csrf', (req, res) => {
    res.json({ token: ensureCsrfCookie(req, res) });
  });

  app.post('/cookie-write', (req, _res, next) => {
    req.authMethod = 'cookie';
    next();
  }, requireCsrf, (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/bearer-write', (req, _res, next) => {
    req.authMethod = 'bearer';
    next();
  }, requireCsrf, (_req, res) => {
    res.json({ ok: true });
  });

  return app;
}

describe('CSRF protection', () => {
  it('rejects a cookie-authenticated write without a token', async () => {
    const response = await request(testApp()).post('/cookie-write').send({});
    expect(response.status).toBe(403);
    expect(response.body.error).toMatch(/security check/i);
  });

  it('accepts a write when the cookie and header match', async () => {
    const agent = request.agent(testApp());
    const initial = await agent.get('/csrf');
    const token = initial.body.token as string;
    const setCookie = ([] as string[]).concat(initial.headers['set-cookie'] ?? []).join(';');
    expect(setCookie).toContain('qb_csrf=');
    expect(setCookie).not.toMatch(/HttpOnly/i);

    const response = await agent
      .post('/cookie-write')
      .set('X-CSRF-Token', token)
      .send({});
    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
  });

  it('rejects a mismatched header token', async () => {
    const agent = request.agent(testApp());
    const initial = await agent.get('/csrf');
    const token = initial.body.token as string;

    const response = await agent
      .post('/cookie-write')
      .set('X-CSRF-Token', `${token}-tampered`)
      .send({});
    expect(response.status).toBe(403);
  });

  it('does not require CSRF for bearer API clients', async () => {
    const response = await request(testApp()).post('/bearer-write').send({});
    expect(response.status).toBe(200);
  });
});

describe('readCookie', () => {
  it('parses a named cookie and ignores lookalikes', () => {
    const req = { headers: { cookie: 'other=1; qb_session=abc%20123; qb_csrf=xyz' } } as never;
    expect(readCookie(req, 'qb_session')).toBe('abc 123');
    expect(readCookie(req, 'qb_csrf')).toBe('xyz');
    expect(readCookie(req, 'missing')).toBeUndefined();
  });
});
