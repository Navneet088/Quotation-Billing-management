export interface Company {
  id: string;
  name: string;
  logoPath: string | null;
  signaturePath: string | null;
  gstin: string | null;
  pan: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  stateCode: string | null;
  pincode: string | null;
  mobile: string | null;
  email: string | null;
  website: string | null;
  bankName: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  upiId: string | null;
  termsConditions: string | null;
}

export interface DashboardData {
  generatedAt: string;
  totals: {
    quotationsToday: number;
    invoicesToday: number;
    totalSales: number;
    totalPurchases: number;
    totalCustomers: number;
    totalSuppliers: number;
    pendingPayments: { count: number; amount: number };
    overdue: { count: number; amount: number };
    outstandingBalance: number;
  };
  monthly: { months: string[]; sales: number[]; purchases: number[]; collections: number[] };
  quotationConversion: { byStatus: Record<string, number>; rate: number | null };
  recentActivity: { id: string; action: string; entity: string; summary: string | null; createdAt: string }[];
}
