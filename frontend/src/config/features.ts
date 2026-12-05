/**
 * SRD v2 V1 feature flags.
 *
 * The codebase still contains the wider billing suite. V1 is quotation-only, so
 * out-of-scope modules are hidden from navigation and quick actions here rather
 * than deleted — flipping a flag brings the feature back later.
 */
export const features = {
  quotations: true,
  invoices: false,
  proforma: false,
  purchaseOrders: false,
  deliveryNotes: false,
  paymentReceipts: false,
  creditNotes: false,
  debitNotes: false,
  suppliers: false,
  expenses: false,
  reports: true,
  globalSearch: false,
  backup: false,
  ai: false,
  documentConversion: false,
  // Public links are required for WhatsApp/Email sharing; online accept/reject
  // is explicitly out of scope for V1 (SRD v2), so it stays behind its own flag.
  publicLinks: true,
  publicApproval: false,
  customerOutstanding: false,
  darkTheme: true,
  offlinePwa: false,
} as const;

export type FeatureKey = keyof typeof features;
