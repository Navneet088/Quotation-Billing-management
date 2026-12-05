import { AsyncLocalStorage } from 'async_hooks';

/** Bootstrap ids created by the SRD v2 migration for the original single owner. */
export const DEFAULT_USER_ID = '00000000-0000-0000-0000-000000000001';
export const DEFAULT_BUSINESS_ID = '00000000-0000-0000-0000-000000000002';

export interface TenantContext {
  userId: string;
  businessId: string;
  email?: string;
}

/**
 * Per-request tenant context. Services read the active business from here so
 * every query can stay scoped without threading an extra argument through
 * dozens of signatures.
 */
export const tenantStore = new AsyncLocalStorage<TenantContext>();

export function tryBusinessId(): string | undefined {
  return tenantStore.getStore()?.businessId;
}

/** Active business id, falling back to the bootstrapped owner outside a request. */
export function currentBusinessId(): string {
  return tryBusinessId() ?? DEFAULT_BUSINESS_ID;
}

export function currentUserId(): string {
  return tenantStore.getStore()?.userId ?? DEFAULT_USER_ID;
}
