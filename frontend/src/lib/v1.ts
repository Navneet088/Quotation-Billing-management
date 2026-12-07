/**
 * Strict SRD v2 / V1 visibility.
 *
 * The full suite (invoices, purchase orders, reports, …) remains installed and
 * keeps its production data. Set VITE_V1_MODE=true at build time to expose the
 * quotation-only V1 surface: dashboard, quotations, clients, catalogue,
 * business profile, settings, notifications and search.
 */
export const V1_MODE = import.meta.env.VITE_V1_MODE === 'true';

const V1_PREFIXES = [
  '/quotations',
  '/customers',
  '/products',
  '/company',
  '/settings',
  '/notifications',
  '/search',
];

export function isV1Path(pathname: string): boolean {
  if (!V1_MODE) return true;
  if (pathname === '/') return true;
  return V1_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}
