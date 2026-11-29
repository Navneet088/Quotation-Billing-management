import { createBrowserRouter } from 'react-router-dom';
import DashboardLayout from '@/layouts/DashboardLayout';
import DashboardPage from '@/pages/DashboardPage';
import CompanyProfilePage from '@/pages/CompanyProfilePage';
import CreditNotesPage from '@/pages/CreditNotesPage';
import CustomersPage from '@/pages/CustomersPage';

// Module routes (customers, quotations, ...) are registered here as each phase lands.
export const router = createBrowserRouter([
  {
    path: '/',
    element: <DashboardLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'company', element: <CompanyProfilePage /> },
      { path: 'credit-notes', element: <CreditNotesPage /> },
      { path: 'customers', element: <CustomersPage /> },
    ],
  },
]);
