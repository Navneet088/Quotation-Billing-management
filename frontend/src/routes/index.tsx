import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import DashboardLayout from '@/layouts/DashboardLayout';
import { api } from '@/services/api';

/**
 * Pages are code-split: the initial bundle only carries the shell, and each
 * route pulls in its own chunk (Recharts and the big editors stay out of the
 * first paint). A tiny centered fallback bridges the chunk fetch.
 */
function PageFallback() {
  return (
    <div className="flex items-center justify-center py-24 text-sm text-slate-400">
      <span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
      Loading page…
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

/** When the server has auth on, the whole app shell requires a stored token. */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { data, isLoading } = useQuery({
    queryKey: ['auth', 'status'],
    queryFn: () => api.get<{ authEnabled: boolean }>('/auth/status'),
    staleTime: 60_000,
  });
  if (isLoading) return <PageFallback />;
  const token = (() => { try { return localStorage.getItem('auth_token'); } catch { return null; } })();
  if (data?.authEnabled && !token) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return <>{children}</>;
}

export const router = createBrowserRouter([
  // Public share links live outside the app layout (customer-facing, no auth).
  { path: '/public/quotations/:token', element: lazyPage(() => import('@/pages/PublicQuotationPage')) },
  { path: '/public/invoices/:token', element: lazyPage(() => import('@/pages/PublicInvoicePage')) },
  { path: '/login', element: lazyPage(() => import('@/pages/LoginPage')) },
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
