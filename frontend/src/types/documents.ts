import type { Decimal as DecimalType } from 'decimal.js';

export type TaxType = 'INTRA_STATE' | 'INTER_STATE' | 'NONE';

export interface DocumentItem {
  id?: string;
  productId?: string | null;
  position?: number;
  name: string;
  description?: string | null;
  hsnSac?: string | null;
  unit: string;
  quantity: string | number;
  rate: string | number;
  discountPct?: string | number;
  discountAmt: string | number;
  gstRate: string | number;
  taxable: string | number;
  cgst: string | number;
  sgst: string | number;
  igst: string | number;
  total: string | number;
  /** Portion of the document-level overall discount allocated to this line. */
  overallDiscountAmt?: string | number;
  /** Optional lines are printed on the quotation but excluded from the payable total. */
  isOptional?: boolean;
  /** Optional lines can be pulled into the total when the customer selects them. */
  includeInTotal?: boolean;
}

/** Prisma Decimal instances arrive through JSON as strings; Number() them at the edge. */
export function num(v: string | number | null | undefined): number {
  if (v == null) return 0;
  if (typeof v === 'object' && v !== null && 'toNumber' in v) return (v as unknown as DecimalType).toNumber();
  return Number(v);
}

export interface Customer {
  id: string;
  name: string;
  contactPerson?: string | null;
  mobile?: string | null;
  email?: string | null;
  gstin?: string | null;
  gstRegistered?: 'YES' | 'NO' | 'UNKNOWN';
  customerType?: string;
  billingAddress?: string | null;
  shippingAddress?: string | null;
  state?: string | null;
  stateCode?: string | null;
  city?: string | null;
  pincode?: string | null;
  country?: string | null;
  isActive?: boolean;
}

export interface CustomerSnapshot {
  name?: string | null;
  gstin?: string | null;
  gstRegistered?: 'YES' | 'NO' | 'UNKNOWN';
  address?: string | null;
  shippingAddress?: string | null;
  mobile?: string | null;
  email?: string | null;
  state?: string | null;
  city?: string | null;
  pincode?: string | null;
  country?: string | null;
}

export interface CompanySnapshot {
  name?: string | null;
  gstin?: string | null;
  pan?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  stateCode?: string | null;
  pincode?: string | null;
  country?: string | null;
  mobile?: string | null;
  email?: string | null;
  website?: string | null;
  bankName?: string | null;
  accountHolder?: string | null;
  bankBranch?: string | null;
  accountNumber?: string | null;
  ifsc?: string | null;
  upiId?: string | null;
  logoPath?: string | null;
  signaturePath?: string | null;
  stampPath?: string | null;
  termsConditions?: string | null;
  brandColor?: string | null;
  logoPosition?: string | null;
  showGst?: boolean | null;
  showBank?: boolean | null;
  showSignature?: boolean | null;
  showStamp?: boolean | null;
  showDescriptions?: boolean | null;
  pdfFooter?: string | null;
  signatoryName?: string | null;
  thankYouMessage?: string | null;
  defaultTemplate?: string | null;
  defaultPdfLanguage?: string | null;
  defaultTaxMode?: string | null;
  defaultValidityDays?: number | null;
}

export type OverallDiscountType = 'NONE' | 'PERCENT' | 'AMOUNT';
export type PdfLanguage = 'EN' | 'HI';
export type PdfTemplate = 'classic' | 'modern' | 'minimal';

export interface QuotationCharge {
  id?: string;
  name: string;
  amount: string | number;
  isTaxable: boolean;
  gstRate: string | number;
  cgst?: string | number;
  sgst?: string | number;
  igst?: string | number;
  taxAmount?: string | number;
  total?: string | number;
}

export interface QuotationRevision {
  id: string;
  revisionNumber: number;
  summary?: string | null;
  changedBy?: string | null;
  changedAt: string;
  data?: unknown;
}

export interface Invoice {
  id: string;
  number: string;
  customerId: string;
  quotationId?: string | null;
  proformaId?: string | null;
  date: string;
  dueDate?: string | null;
  status: 'DRAFT' | 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'CANCELLED';
  taxType: TaxType;
  pricesIncludeTax: boolean;
  subtotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freight: string;
  roundOff: string;
  grandTotal: string;
  amountPaid: string;
  balanceDue: string;
  paymentTerms?: string | null;
  transportDetails?: string | null;
  vehicleNumber?: string | null;
  notes?: string | null;
  terms?: string | null;
  customerSnapshot: CustomerSnapshot;
  companySnapshot: CompanySnapshot;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: { id: string; name: string; state?: string | null } | null;
  items: DocumentItem[];
  allocations?: PaymentAllocation[];
  creditNotes?: { id: string; number: string; grandTotal: string; date: string }[];
}

export interface PaymentAllocation {
  id: string;
  invoiceId: string;
  amount: string;
  invoice?: { id: string; number: string; grandTotal: string; status: string };
  receipt?: { number: string; date: string; mode: string; cancelledAt?: string | null };
}

export interface PaymentReceipt {
  id: string;
  number: string;
  customerId: string;
  date: string;
  mode: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD' | 'OTHER';
  amount: string;
  unallocated: string;
  transactionRef?: string | null;
  remarks?: string | null;
  customerSnapshot: CustomerSnapshot;
  companySnapshot: CompanySnapshot;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: { id: string; name: string } | null;
  allocations?: PaymentAllocation[];
}

export interface Quotation {
  id: string;
  number: string;
  customerId: string;
  date: string;
  validUntil?: string | null;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'CONVERTED';
  taxType: TaxType;
  pricesIncludeTax: boolean;
  subject?: string | null;
  projectName?: string | null;
  referenceNumber?: string | null;
  subtotal: string;
  discountTotal: string;
  overallDiscountType: OverallDiscountType;
  overallDiscountValue: string;
  overallDiscountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freight: string;
  chargesTotal: string;
  chargesTaxTotal: string;
  roundOff: string;
  grandTotal: string;
  notes?: string | null;
  terms?: string | null;
  paymentTerms?: string | null;
  deliveryTimeline?: string | null;
  warranty?: string | null;
  additionalInstructions?: string | null;
  pdfLanguage: PdfLanguage;
  template: PdfTemplate | string;
  revisionNumber: number;
  customerSnapshot: CustomerSnapshot;
  companySnapshot: CompanySnapshot;
  publicToken?: string | null;
  respondedAt?: string | null;
  convertedToType?: string | null;
  convertedToId?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: { id: string; name: string } | null;
  items: DocumentItem[];
  charges?: QuotationCharge[];
  revisions?: QuotationRevision[];
  _count?: { revisions: number };
}

export interface ProductLite {
  id: string;
  name: string;
  sku?: string | null;
  hsnSac?: string | null;
  unit: string;
  gstRate: string;
  sellingPrice: string;
  isService?: boolean;
  isActive?: boolean;
  description?: string | null;
}

export interface ProformaInvoice {
  id: string;
  number: string;
  customerId: string;
  date: string;
  validUntil?: string | null;
  status: 'DRAFT' | 'SENT' | 'CONVERTED' | 'CANCELLED';
  taxType: TaxType;
  pricesIncludeTax: boolean;
  subtotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freight: string;
  roundOff: string;
  grandTotal: string;
  notes?: string | null;
  terms?: string | null;
  convertedInvoiceId?: string | null;
  customerSnapshot: CustomerSnapshot;
  companySnapshot: CompanySnapshot;
  createdAt: string;
  updatedAt: string;
  customer?: { id: string; name: string } | null;
  items: DocumentItem[];
}

export interface PurchaseOrder {
  id: string;
  number: string;
  supplierId: string;
  date: string;
  expectedDelivery?: string | null;
  status: 'OPEN' | 'CLOSED' | 'CANCELLED';
  taxType: TaxType;
  subtotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freight: string;
  roundOff: string;
  grandTotal: string;
  notes?: string | null;
  terms?: string | null;
  supplierSnapshot: { name?: string | null; gstin?: string | null; address?: string | null; mobile?: string | null; email?: string | null; state?: string | null };
  companySnapshot: CompanySnapshot;
  createdAt: string;
  updatedAt: string;
  supplier?: { id: string; name: string } | null;
  items: DocumentItem[];
}

export interface DeliveryNote {
  id: string;
  number: string;
  customerId: string;
  invoiceId?: string | null;
  date: string;
  transportDetails?: string | null;
  vehicleNumber?: string | null;
  receiverName?: string | null;
  remarks?: string | null;
  customerSnapshot: CustomerSnapshot;
  companySnapshot: CompanySnapshot;
  createdAt: string;
  updatedAt: string;
  customer?: { id: string; name: string } | null;
  invoice?: { id: string; number: string } | null;
  items: DeliveryNoteItem[];
}

export interface DeliveryNoteItem {
  id?: string;
  productId?: string | null;
  position?: number;
  name: string;
  hsnSac?: string | null;
  unit: string;
  quantity: string | number;
}

export interface NoteItem {
  id?: string;
  position?: number;
  name: string;
  hsnSac?: string | null;
  unit: string;
  quantity: string | number;
  rate: string | number;
  gstRate: string | number;
  taxable: string | number;
  cgst: string | number;
  sgst: string | number;
  igst: string | number;
  total: string | number;
}

export interface CreditNote {
  id: string;
  number: string;
  customerId: string;
  invoiceId?: string | null;
  date: string;
  reason?: string | null;
  taxType: TaxType;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  roundOff: string;
  grandTotal: string;
  customerSnapshot: CustomerSnapshot;
  companySnapshot: CompanySnapshot;
  createdAt: string;
  updatedAt: string;
  customer?: { id: string; name: string } | null;
  invoice?: { id: string; number: string; grandTotal?: string } | null;
  items: NoteItem[];
}

export interface DebitNote {
  id: string;
  number: string;
  supplierId: string;
  date: string;
  reason?: string | null;
  taxType: TaxType;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  roundOff: string;
  grandTotal: string;
  supplierSnapshot: { name?: string | null; gstin?: string | null; address?: string | null; mobile?: string | null; email?: string | null; state?: string | null };
  companySnapshot: CompanySnapshot;
  createdAt: string;
  updatedAt: string;
  supplier?: { id: string; name: string } | null;
  items: NoteItem[];
}

export interface Expense {
  id: string;
  date: string;
  category: string;
  description?: string | null;
  amount: string;
  gstAmount: string;
  mode: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD' | 'OTHER';
  supplierId?: string | null;
  reference?: string | null;
  attachmentPath?: string | null;
  createdAt: string;
  updatedAt: string;
  supplier?: { id: string; name: string } | null;
}
