import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { enqueueMutation, isNetworkError } from '@/offline/queue';

// Dev: talks to the local API server. Production build (no VITE_API_URL):
// same origin — nginx (or any static host with a proxy) serves /api.
export const API_URL = import.meta.env.VITE_API_URL
  ?? (import.meta.env.PROD ? '/api' : 'http://localhost:4000/api');

export const axiosInstance = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
});

axiosInstance.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem('auth_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  } catch {
    /* storage unavailable */
  }
  return config;
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// On an auth rejection, drop the stale token and send the user to /login.
// Reads are retried twice on transient failures (network blip, cold database,
// 502/503/504) so a temporary server hiccup does not turn into an error dialog.
// Writes are never retried here - a timeout may happen after the row was saved.
axiosInstance.interceptors.response.use(
  (res) => res,
  async (err: AxiosError) => {
    if (err.response?.status === 401 && !String(err.config?.url ?? '').includes('/auth/')) {
      try { localStorage.removeItem('auth_token'); } catch { /* ignore */ }
      if (window.location.pathname !== '/login') {
        window.location.assign(`/login?from=${encodeURIComponent(window.location.pathname)}`);
      }
    }

    const config = err.config as (InternalAxiosRequestConfig & { _retryCount?: number }) | undefined;
    const method = (config?.method ?? 'get').toLowerCase();
    const status = err.response?.status;
    const transient = !err.response || status === 502 || status === 503 || status === 504;
    const aborted = err.code === 'ERR_CANCELED' || config?.signal?.aborted === true;
    const attempt = config?._retryCount ?? 0;

    if (config && method === 'get' && transient && !aborted && attempt < 2) {
      config._retryCount = attempt + 1;
      await sleep(400 * config._retryCount);
      return axiosInstance.request(config);
    }

    return Promise.reject(err);
  },
);

export interface ApiList<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
    /** Set when the mutation was stored in the offline queue instead of failing. */
    public queued?: boolean,
  ) {
    super(message);
  }
}

function toApiError(err: unknown): ApiError {
  if (err instanceof AxiosError) {
    const data = err.response?.data as { error?: string; details?: unknown } | undefined;
    if (err.response?.status === 401) {
      try { localStorage.removeItem('auth_token'); } catch { /* ignore */ }
    }
    const fieldErrors = data?.details && typeof data.details === 'object'
      ? Object.values((data.details as { fieldErrors?: Record<string, string[]> }).fieldErrors ?? {})
          .flat().join('; ')
      : undefined;
    return new ApiError(
      err.response?.status ?? 0,
      data?.error ?? fieldErrors ?? err.message,
      data?.details,
    );
  }
  return new ApiError(0, err instanceof Error ? err.message : 'Unknown error');
}

/**
 * Mutation failure handling: when the request never reached the server
 * (offline / server down) the mutation is stored in the IndexedDB sync queue
 * and a queued ApiError is thrown so the UI can explain what happened.
 */
async function handleMutationFailure(e: unknown, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, label?: string): Promise<never> {
  if (isNetworkError(e)) {
    const queued = await enqueueMutation({ method, path, body, label: label ?? `${method} ${path}`, createdAt: Date.now() });
    if (queued) {
      throw new ApiError(
        -1,
        "You're offline — this change was queued and will sync automatically when you reconnect.",
        undefined,
        true,
      );
    }
    throw new ApiError(0, 'You are offline — attachments need an internet connection, so this change was not queued.');
  }
  throw toApiError(e);
}

export const api = {
  get: async <T>(path: string, params?: Record<string, unknown>): Promise<T> => {
    try {
      const res = await axiosInstance.get<T>(path, { params });
      return res.data;
    } catch (e) {
      throw toApiError(e);
    }
  },
  post: async <T>(path: string, data?: unknown): Promise<T> => {
    try {
      const res = await axiosInstance.post<T>(path, data ?? {});
      return res.data;
    } catch (e) {
      return await handleMutationFailure(e, 'POST', path, data ?? {});
    }
  },
  postForm: async <T>(path: string, form: FormData): Promise<T> => {
    try {
      const res = await axiosInstance.post<T>(path, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      return res.data;
    } catch (e) {
      return await handleMutationFailure(e, 'POST', path, form);
    }
  },
  putForm: async <T>(path: string, form: FormData): Promise<T> => {
    try {
      const res = await axiosInstance.put<T>(path, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      return res.data;
    } catch (e) {
      return await handleMutationFailure(e, 'PUT', path, form);
    }
  },
  put: async <T>(path: string, data?: unknown): Promise<T> => {
    try {
      const res = await axiosInstance.put<T>(path, data ?? {});
      return res.data;
    } catch (e) {
      return await handleMutationFailure(e, 'PUT', path, data ?? {});
    }
  },
  patch: async <T>(path: string, data?: unknown): Promise<T> => {
    try {
      const res = await axiosInstance.patch<T>(path, data ?? {});
      return res.data;
    } catch (e) {
      return await handleMutationFailure(e, 'PATCH', path, data ?? {});
    }
  },
  del: async <T>(path: string): Promise<T> => {
    try {
      const res = await axiosInstance.delete<T>(path);
      return res.data;
    } catch (e) {
      return await handleMutationFailure(e, 'DELETE', path);
    }
  },
  /**
   * URL for direct browser navigation (downloads, PDF tabs, <img> tags).
   * Browser navigation cannot send the Authorization header, so the JWT is
   * appended as a query parameter — requireAuth accepts it for file GETs.
   */
  downloadUrl: (path: string) => {
    try {
      const token = localStorage.getItem('auth_token');
      if (token) return `${API_URL}${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
    } catch {
      /* storage unavailable */
    }
    return `${API_URL}${path}`;
  },
  /** Absolute URL for uploaded files proxied by the backend's /uploads route. */
  uploadUrl: (path: string) => {
    const base = `${API_URL.replace(/\/api\/?$/, '')}/uploads/${path}`;
    try {
      const token = localStorage.getItem('auth_token');
      if (token) return `${base}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
    } catch {
      /* storage unavailable */
    }
    return base;
  },
};
