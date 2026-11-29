const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api';
/** Origin that serves /uploads (the API URL without its /api suffix). */
export const API_ORIGIN = BASE.replace(/\/api\/?$/, '');

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export function getToken() {
  try { return localStorage.getItem('auth_token'); } catch { return null; }
}

async function request<T>(path: string, init: RequestInit, json: boolean): Promise<T> {
  const t = getToken();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(json ? { 'Content-Type': 'application/json' } : {}),
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
      ...init.headers,
    },
  });
  if (res.status === 401) {
    try { localStorage.removeItem('auth_token'); } catch { /* ignore */ }
  }
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body?.error ?? res.statusText, body?.details);
  return body as T;
}

export const api = <T,>(path: string, init: RequestInit = {}) => request<T>(path, init, true);

export const http = {
  get: <T,>(p: string) => request<T>(p, {}, true),
  post: <T,>(p: string, data?: unknown) => request<T>(p, { method: 'POST', body: JSON.stringify(data ?? {}) }, true),
  put: <T,>(p: string, data?: unknown) => request<T>(p, { method: 'PUT', body: JSON.stringify(data ?? {}) }, true),
  del: <T,>(p: string) => request<T>(p, { method: 'DELETE' }, true),
  /** Multipart upload; the browser sets the boundary header itself. */
  upload: <T,>(p: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<T>(p, { method: 'POST', body: fd }, false);
  },
};
