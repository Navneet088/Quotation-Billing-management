import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFileKey,
  contentTypeForKey,
  isSafeStorageKey,
  storageBackend,
} from './storage.service';

describe('storage keys', () => {
  it('keeps a safe extension and lowercases it', () => {
    expect(buildFileKey('Logo.PNG')).toMatch(/^[0-9a-f-]{36}\.png$/);
    expect(buildFileKey('bill.pdf')).toMatch(/^[0-9a-f-]{36}\.pdf$/);
  });

  it('falls back to the mime type when the name has no usable extension', () => {
    expect(buildFileKey('scan', 'image/jpeg')).toMatch(/\.jpg$/);
    expect(buildFileKey('scan')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('never lets a client-supplied name escape the storage root', () => {
    expect(buildFileKey('../../etc/passwd')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('accepts generated keys and rejects traversal or separators', () => {
    expect(isSafeStorageKey('a1b2-c3.png')).toBe(true);
    expect(isSafeStorageKey('../secret')).toBe(false);
    expect(isSafeStorageKey('nested/file.png')).toBe(false);
    expect(isSafeStorageKey('')).toBe(false);
  });

  it('maps file extensions to browser-safe content types', () => {
    expect(contentTypeForKey('x.PNG')).toBe('image/png');
    expect(contentTypeForKey('x.jpg')).toBe('image/jpeg');
    expect(contentTypeForKey('x.pdf')).toBe('application/pdf');
    expect(contentTypeForKey('x.bin')).toBe('application/octet-stream');
  });

  it('defaults to local disk when Supabase storage is not configured', () => {
    expect(storageBackend()).toBe('local');
  });
});

describe('supabase storage backend', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  function enableSupabase() {
    vi.resetModules();
    vi.stubEnv('SUPABASE_URL', 'https://demo.supabase.co');
    vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_test_key');
    vi.stubEnv('SUPABASE_STORAGE_BUCKET', 'uploads');
  }

  it('uploads bytes through the Storage REST API with the service-role key', async () => {
    enableSupabase();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const storage = await import('./storage.service');
    expect(storage.storageBackend()).toBe('supabase');

    const key = await storage.storeUpload({
      buffer: Buffer.from('logo-bytes'),
      originalname: 'Logo.PNG',
      mimetype: 'image/png',
    });

    expect(key).toMatch(/^[0-9a-f-]{36}\.png$/);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://demo.supabase.co/storage/v1/object/uploads/${key}`);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sb_secret_test_key');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('image/png');
  });

  it('still accepts a legacy service_role JWT', async () => {
    vi.resetModules();
    vi.stubEnv('SUPABASE_URL', 'https://demo.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'legacy-service-role-jwt');
    const storage = await import('./storage.service');
    expect(storage.storageBackend()).toBe('supabase');
    expect(storage.supabaseKey()).toBe('legacy-service-role-jwt');
  });

  it('downloads and deletes through the Storage REST API', async () => {
    enableSupabase();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const storage = await import('./storage.service');
    const file = await storage.readUpload('abc.png');
    expect([...file]).toEqual([1, 2, 3]);

    await storage.deleteUpload('abc.png');
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe('https://demo.supabase.co/storage/v1/object/uploads');
    expect(init.method).toBe('DELETE');
    expect(JSON.parse(String(init.body))).toEqual({ prefixes: ['abc.png'] });
  });

  it('surfaces a provider failure instead of silently dropping the file', async () => {
    enableSupabase();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('bucket not found', { status: 404 })),
    );

    const storage = await import('./storage.service');
    await expect(
      storage.storeUpload({ buffer: Buffer.from('x'), originalname: 'a.pdf', mimetype: 'application/pdf' }),
    ).rejects.toThrow(/Supabase Storage returned 404/);
  });
});
