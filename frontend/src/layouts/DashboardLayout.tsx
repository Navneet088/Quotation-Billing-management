import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import {
  LayoutDashboard, FileText, Receipt, FileCheck2, ShoppingCart, PackageCheck, Wallet,
  Users, Truck, Package, BarChart3, Search, Bell, Building2, Settings, DatabaseBackup,
  Moon, Sun, Menu, X, Wifi, WifiOff, Plus, ChevronDown, FileMinus, FilePlus2,
} from 'lucide-react';
import { useUi } from '@/store/ui';
import { cn } from '@/lib/utils';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useOnline } from '@/hooks/useOnline';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { queuedCount } from '@/offline/queue';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
}

/** Sidebar entries grouped into labeled sections so 19 links stay scannable. */
const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/search', label: 'Global Search', icon: Search },
      { to: '/notifications', label: 'Notifications', icon: Bell },
    ],
  },
  {
    label: 'Documents',
    items: [
      { to: '/quotations', label: 'Quotations', icon: FileText },
      { to: '/invoices', label: 'Invoices', icon: Receipt },
      { to: '/proforma-invoices', label: 'Proforma Invoices', icon: FileCheck2 },
      { to: '/purchase-orders', label: 'Purchase Orders', icon: ShoppingCart },
      { to: '/delivery-notes', label: 'Delivery Notes', icon: PackageCheck },
      { to: '/receipts', label: 'Payment Receipts', icon: Wallet },
      { to: '/credit-notes', label: 'Credit Notes', icon: FileMinus },
      { to: '/debit-notes', label: 'Debit Notes', icon: FilePlus2 },
    ],
  },
  {
    label: 'Business',
    items: [
      { to: '/customers', label: 'Customers', icon: Users },
      { to: '/suppliers', label: 'Suppliers', icon: Truck },
      { to: '/products', label: 'Products & Services', icon: Package },
      { to: '/expenses', label: 'Expenses', icon: Wallet },
    ],
  },
  {
    label: 'Insights',
    items: [{ to: '/reports', label: 'Reports & Analytics', icon: BarChart3 }],
  },
  {
    label: 'System',
    items: [
      { to: '/company', label: 'Company Profile', icon: Building2 },
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/backup', label: 'Backup & Restore', icon: DatabaseBackup },
    ],
  },
];

const quickCreate = [
  { to: '/quotations/new', label: 'New Quotation' },
  { to: '/invoices/new', label: 'New Invoice' },
  { to: '/purchase-orders/new', label: 'New Purchase Order' },
  { to: '/proforma-invoices/new', label: 'New Proforma Invoice' },
  { to: '/delivery-notes/new', label: 'New Delivery Note' },
  { to: '/credit-notes/new', label: 'New Credit Note' },
  { to: '/receipts/new', label: 'New Payment Receipt' },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      <div className="flex items-center gap-2 px-4 py-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">Q</div>
        <div>
          <p className="text-sm font-semibold leading-tight text-slate-900 dark:text-slate-50">QuoteBill</p>
          <p className="text-[10px] text-slate-400">Quotation & Billing Pro</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-2 pb-4">
        {navGroups.map(({ label, items }) => (
          <div key={label}>
            <p className="px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">{label}</p>
            {items.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] font-medium transition-colors',
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700',
                  )
                }
              >
                <Icon size={16} className="shrink-0" />
                <span className="truncate">{label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-slate-200 px-3 py-3 dark:border-slate-700">
        <SyncStatus />
      </div>
    </>
  );
}

function SyncStatus() {
  const online = useOnline();
  const pending = useQuery({
    queryKey: ['offline', 'count'],
    queryFn: queuedCount,
    refetchInterval: 30_000,
  });
  const queued = pending.data ?? 0;
  return (
    <div className="flex items-center gap-2 text-xs">
      {online ? (
        <>
          <Wifi size={13} className="text-emerald-600" />
          <span className={queued > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>
            {queued > 0 ? `Online · ${queued} queued for sync` : 'Online · Synced'}
          </span>
        </>
      ) : (
        <>
          <WifiOff size={13} className="text-amber-600" />
          <span className="text-amber-700 dark:text-amber-400">
            Offline{queued > 0 ? ` · ${queued} draft${queued === 1 ? '' : 's'} queued` : ''}
          </span>
        </>
      )}
    </div>
  );
}

function QuickCreate() {
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
          <Plus size={16} /> <span className="hidden sm:inline">Create</span> <ChevronDown size={13} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Create document</DropdownMenuLabel>
        {quickCreate.map((q) => (
          <DropdownMenuItem key={q.to} onSelect={() => navigate(q.to)}>
            {q.label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/customers?new=1')}>New Customer</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/products?new=1')}>New Product</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Topbar() {
  const { theme, setTheme } = useUi();
  const navigate = useNavigate();

  const { data: unread } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    refetchInterval: 60_000,
  });

  return (
    <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
      <div className="flex items-center gap-2">
        <button aria-label="Open menu" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 md:hidden" onClick={() => useUi.getState().setMobileNav(true)}>
          <Menu size={20} />
        </button>
        <button
          onClick={() => navigate('/search')}
          className="hidden items-center gap-2 rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-400 hover:border-blue-400 hover:text-slate-600 dark:border-slate-600 sm:flex"
        >
          <Search size={13} /> Search everything
          <kbd className="ml-2 rounded border border-slate-300 px-1 text-[10px] dark:border-slate-600">Ctrl K</kbd>
        </button>
      </div>
      <div className="flex items-center gap-1.5">
        <QuickCreate />
        <button aria-label="Notifications" onClick={() => navigate('/notifications')} className="relative rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700">
          <Bell size={17} />
          {(unread?.count ?? 0) > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-0.5 text-[9px] font-bold text-white">
              {unread!.count > 99 ? '99+' : unread!.count}
            </span>
          )}
        </button>
        <button aria-label="Toggle theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700">
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>
    </header>
  );
}

export default function DashboardLayout() {
  const { sidebarOpen, toggleSidebar, mobileNav, setMobileNav, theme } = useUi();
  const location = useLocation();
  const navigate = useNavigate();
  useOfflineSync(); // replays the offline mutation queue when the connection returns

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    setMobileNav(false);
  }, [location.pathname, setMobileNav]);

  // Ctrl+K / Cmd+K jumps to global search from anywhere.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate('/search');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [navigate]);

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-900">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-slate-200 bg-white transition-all dark:border-slate-700 dark:bg-slate-800 md:flex',
          sidebarOpen ? 'w-60' : 'w-[68px] overflow-hidden',
        )}
      >
        <SidebarContent />
        <button
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          onClick={toggleSidebar}
          className="absolute -right-3 top-6 z-10 hidden h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-blue-600 dark:border-slate-600 dark:bg-slate-800 md:flex"
        >
          <ChevronDown size={13} className={cn('transition-transform', sidebarOpen ? 'rotate-90' : '-rotate-90')} />
        </button>
      </aside>

      {/* Mobile drawer */}
      {mobileNav && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileNav(false)} />
          <aside className="absolute left-0 top-0 flex h-full w-64 flex-col bg-white dark:bg-slate-800">
            <button aria-label="Close menu" onClick={() => setMobileNav(false)} className="absolute right-3 top-3 text-slate-500">
              <X size={18} />
            </button>
            <SidebarContent onNavigate={() => setMobileNav(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
