import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import DashboardLayout from '@/layouts/DashboardLayout';
import { api } from '@/services/api';
import { isV1Path } from '@/lib/v1';

/**
 * Pages are code-split: the initial bundle only carries the shell, and each
 * route pulls in its own chunk (Recharts and the big editors stay out of the
 * first paint). A tiny centered fallback bridges the chunk fetch.
 */
function PageFallback() {
  return (
    <div className="flex items-center justify-center px-4 py-24">
      <div className="w-full max-w-sm animate-fade-up rounded-2xl border border-slate-200/80 bg-white/80 p-6 shadow-soft backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/25">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          </span>
          <div>
            <p className="font-display text-sm font-semibold text-slate-800 dark:text-slate-100">Loading page…</p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">Getting things ready for you</p>
          </div>
        </div>
        <div className="space-y-2.5">
          <div className="skeleton-shimmer h-3 w-full" />
          <div className="skeleton-shimmer h-3 w-4/5" />
          <div className="skeleton-shimmer h-3 w-2/3" />
        </div>
      </div>
    </div>
  );
}

const lazyPage = (load: () => Promise<{ default: React.ComponentType }>) => {
  const Page = lazy(load);
  return (
    <Suspense fallback={<PageFallback />}>
      <Page />
    </Suspense>
  );
};

/** When the server has auth on, the app shell requires a valid session cookie. */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { data: status, isLoading: statusLoading } = useQuery({
    queryKey: ['auth', 'status'],
    queryFn: () => api.get<{ authEnabled: boolean }>('/auth/status'),
    staleTime: 60_000,
  });
  const me = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => api.get<{ hasBusinessProfile: boolean }>('/auth/me'),
    enabled: !statusLoading,
    staleTime: 60_000,
    retry: false,
  });
  if (statusLoading) return <PageFallback />;
  if (status?.authEnabled) {
    if (me.isLoading) return <PageFallback />;
    if (me.isError) {
      return <Navigate to="/login" state={{ from: location.pathname }} replace />;
    }
  }
  // First login: force the business setup step before the dashboard.
  if (me.data && me.data.hasBusinessProfile === false && location.pathname !== '/company') {
    return <Navigate to="/company?onboarding=1" replace />;
  }
  // Optional strict V1 surface: out-of-scope modules redirect to the dashboard.
  if (!isV1Path(location.pathname)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export const router = createBrowserRouter([
  // Public share links live outside the app layout (customer-facing, no auth).
  { path: '/public/quotations/:token', element: lazyPage(() => import('@/pages/PublicQuotationPage')) },
  { path: '/public/invoices/:token', element: lazyPage(() => import('@/pages/PublicInvoicePage')) },
  { path: '/login', element: lazyPage(() => import('@/pages/LoginPage')) },
  { path: '/register', element: lazyPage(() => import('@/pages/RegisterPage')) },
  { path: '/forgot-password', element: lazyPage(() => import('@/pages/ForgotPasswordPage')) },
  { path: '/reset-password', element: lazyPage(() => import('@/pages/ResetPasswordPage')) },
  { path: '/verify-email', element: lazyPage(() => import('@/pages/VerifyEmailPage')) },
  {
    path: '/',
    element: (
      <RequireAuth>
        <DashboardLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: lazyPage(() => import('@/pages/DashboardPage')) },
      { path: 'company', element: lazyPage(() => import('@/pages/CompanyPage')) },
      { path: 'templates', element: lazyPage(() => import('@/pages/TemplatesPage')) },
      { path: 'customers', element: lazyPage(() => import('@/pages/CustomersPage')) },
      { path: 'customers/:id', element: lazyPage(() => import('@/pages/CustomerDetailPage')) },
      { path: 'suppliers', element: lazyPage(() => import('@/pages/SuppliersPage')) },
      { path: 'products', element: lazyPage(() => import('@/pages/ProductsPage')) },
      { path: 'quotations', element: lazyPage(() => import('@/pages/QuotationsPage')) },
      { path: 'quotations/new', element: lazyPage(() => import('@/pages/QuotationEditorPage')) },
      { path: 'quotations/:id', element: lazyPage(() => import('@/pages/QuotationDetailPage')) },
      { path: 'quotations/:id/edit', element: lazyPage(() => import('@/pages/QuotationEditorPage')) },
      { path: 'invoices', element: lazyPage(() => import('@/pages/InvoicesPage')) },
      { path: 'invoices/new', element: lazyPage(() => import('@/pages/InvoiceEditorPage')) },
      { path: 'invoices/:id', element: lazyPage(() => import('@/pages/InvoiceDetailPage')) },
      { path: 'invoices/:id/edit', element: lazyPage(() => import('@/pages/InvoiceEditorPage')) },
      { path: 'receipts', element: lazyPage(() => import('@/pages/ReceiptsPage')) },
      { path: 'receipts/new', element: lazyPage(() => import('@/pages/ReceiptsPage')) },
      { path: 'receipts/:id', element: lazyPage(() => import('@/pages/ReceiptDetailPage')) },
      { path: 'proforma-invoices', element: lazyPage(() => import('@/pages/ProformaInvoicesPage')) },
      { path: 'proforma-invoices/new', element: lazyPage(() => import('@/pages/ProformaEditorPage')) },
      { path: 'proforma-invoices/:id', element: lazyPage(() => import('@/pages/ProformaDetailPage')) },
      { path: 'proforma-invoices/:id/edit', element: lazyPage(() => import('@/pages/ProformaEditorPage')) },
      { path: 'purchase-orders', element: lazyPage(() => import('@/pages/PurchaseOrdersPage')) },
      { path: 'purchase-orders/new', element: lazyPage(() => import('@/pages/PurchaseOrderEditorPage')) },
      { path: 'purchase-orders/:id', element: lazyPage(() => import('@/pages/PurchaseOrderDetailPage')) },
      { path: 'purchase-orders/:id/edit', element: lazyPage(() => import('@/pages/PurchaseOrderEditorPage')) },
      { path: 'delivery-notes', element: lazyPage(() => import('@/pages/DeliveryNotesPage')) },
      { path: 'delivery-notes/new', element: lazyPage(() => import('@/pages/DeliveryNoteEditorPage')) },
      { path: 'delivery-notes/:id', element: lazyPage(() => import('@/pages/DeliveryNoteDetailPage')) },
      { path: 'delivery-notes/:id/edit', element: lazyPage(() => import('@/pages/DeliveryNoteEditorPage')) },
      { path: 'credit-notes', element: lazyPage(() => import('@/pages/CreditNotesPage')) },
      { path: 'credit-notes/new', element: lazyPage(() => import('@/pages/CreditNoteEditorPage')) },
      { path: 'credit-notes/:id', element: lazyPage(() => import('@/pages/CreditNoteDetailPage')) },
      { path: 'credit-notes/:id/edit', element: lazyPage(() => import('@/pages/CreditNoteEditorPage')) },
      { path: 'debit-notes', element: lazyPage(() => import('@/pages/DebitNotesPage')) },
      { path: 'debit-notes/new', element: lazyPage(() => import('@/pages/DebitNoteEditorPage')) },
      { path: 'debit-notes/:id', element: lazyPage(() => import('@/pages/DebitNoteDetailPage')) },
      { path: 'debit-notes/:id/edit', element: lazyPage(() => import('@/pages/DebitNoteEditorPage')) },
      { path: 'expenses', element: lazyPage(() => import('@/pages/ExpensesPage')) },
      { path: 'reports', element: lazyPage(() => import('@/pages/ReportsPage')) },
      { path: 'search', element: lazyPage(() => import('@/pages/SearchPage')) },
      { path: 'notifications', element: lazyPage(() => import('@/pages/NotificationsPage')) },
      { path: 'settings', element: lazyPage(() => import('@/pages/SettingsPage')) },
      { path: 'backup', element: lazyPage(() => import('@/pages/BackupPage')) },
    ],
  },
]);
