/**
 * Feature flags for the full quotation & billing suite.
 *
 * Every module ships in this codebase; flags let a deployment hide anything it
 * does not need. All features are enabled so the complete suite (invoices,
 * receipts, notes, expenses, reports, AI, backup, search and public approval)
 * is visible from the navigation.
 */
export const features = {
  quotations: true,
  invoices: true,
  proforma: true,
  purchaseOrders: true,
  deliveryNotes: true,
  paymentReceipts: true,
  creditNotes: true,
  debitNotes: true,
  suppliers: true,
  expenses: true,
  reports: true,
  globalSearch: true,
  backup: true,
  ai: true,
  documentConversion: true,
  // Public links power WhatsApp/Email sharing and online accept/reject.
  publicLinks: true,
  publicApproval: true,
  customerOutstanding: true,
  darkTheme: true,
  offlinePwa: true,
} as const;

export type FeatureKey = keyof typeof features;
