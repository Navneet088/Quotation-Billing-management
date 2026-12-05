import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import {
  LayoutDashboard, Search, BellRing, ScrollText, ReceiptIndianRupee, FileCheck2, ClipboardList,
  PackageCheck, WalletCards, FileMinus, FilePlus2, UsersRound, Truck, Boxes, HandCoins,
  BarChart3, Landmark, Settings2, DatabaseBackup, Moon, Sun, Menu, X, Wifi, WifiOff, ChevronDown,
  LogOut, UserRound, Sparkles, ArrowUpRight, PanelLeftClose, PanelLeftOpen, FileSignature, Command,
  Palette, Languages, type LucideIcon,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useUi } from '@/store/ui';
import { cn } from '@/lib/utils';
import { features, type FeatureKey } from '@/config/features';
import { useT, type TranslationKey } from '@/lib/i18n';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { api } from '@/services/api';
import { useOnline } from '@/hooks/useOnline';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { queuedCount } from '@/offline/queue';

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: LucideIcon;
  /** Tailwind gradient stops used for the icon tile. */
  accent: string;
  /** Hide the item when this V1 feature flag is off. */
  feature?: FeatureKey;
}

/** Sidebar entries grouped into labeled sections; out-of-scope modules are flag-hidden. */
const navGroups: { labelKey: TranslationKey; items: NavItem[] }[] = [
  {
    labelKey: 'overview',
    items: [
      { to: '/', labelKey: 'dashboard', icon: LayoutDashboard, accent: 'from-sky-400 to-blue-600' },
      { to: '/search', labelKey: 'globalSearch', icon: Search, accent: 'from-cyan-400 to-sky-600', feature: 'globalSearch' },
      { to: '/notifications', labelKey: 'notifications', icon: BellRing, accent: 'from-amber-400 to-orange-600' },
    ],
  },
  {
    labelKey: 'documents',
    items: [
      { to: '/quotations', labelKey: 'quotations', icon: ScrollText, accent: 'from-blue-500 to-indigo-600', feature: 'quotations' },
      { to: '/invoices', labelKey: 'invoices', icon: ReceiptIndianRupee, accent: 'from-emerald-400 to-teal-600', feature: 'invoices' },
      { to: '/proforma-invoices', labelKey: 'proformaInvoices', icon: FileCheck2, accent: 'from-teal-400 to-cyan-600', feature: 'proforma' },
      { to: '/purchase-orders', labelKey: 'purchaseOrders', icon: ClipboardList, accent: 'from-violet-400 to-purple-600', feature: 'purchaseOrders' },
      { to: '/delivery-notes', labelKey: 'deliveryNotes', icon: PackageCheck, accent: 'from-orange-400 to-amber-600', feature: 'deliveryNotes' },
      { to: '/receipts', labelKey: 'paymentReceipts', icon: WalletCards, accent: 'from-lime-400 to-emerald-600', feature: 'paymentReceipts' },
      { to: '/credit-notes', labelKey: 'creditNotes', icon: FileMinus, accent: 'from-rose-400 to-pink-600', feature: 'creditNotes' },
      { to: '/debit-notes', labelKey: 'debitNotes', icon: FilePlus2, accent: 'from-fuchsia-400 to-purple-600', feature: 'debitNotes' },
    ],
  },
  {
    labelKey: 'business',
    items: [
      { to: '/customers', labelKey: 'customers', icon: UsersRound, accent: 'from-cyan-400 to-blue-600' },
      { to: '/suppliers', labelKey: 'suppliers', icon: Truck, accent: 'from-amber-400 to-yellow-600', feature: 'suppliers' },
      { to: '/products', labelKey: 'products', icon: Boxes, accent: 'from-indigo-400 to-violet-600' },
      { to: '/expenses', labelKey: 'expenses', icon: HandCoins, accent: 'from-red-400 to-rose-600', feature: 'expenses' },
    ],
  },
  {
    labelKey: 'insights',
    items: [
      { to: '/reports', labelKey: 'reports', icon: BarChart3, accent: 'from-sky-400 to-indigo-600', feature: 'reports' },
    ],
  },
  {
    labelKey: 'system',
    items: [
      { to: '/company', labelKey: 'companyProfile', icon: Landmark, accent: 'from-blue-400 to-indigo-600' },
      { to: '/templates', labelKey: 'pdfTemplates', icon: Palette, accent: 'from-fuchsia-400 to-purple-600' },
      { to: '/settings', labelKey: 'settings', icon: Settings2, accent: 'from-slate-400 to-slate-600' },
      { to: '/backup', labelKey: 'backup', icon: DatabaseBackup, accent: 'from-emerald-400 to-green-600', feature: 'backup' },
    ],
  },
];

const quickCreate: NavItem[] = [
  { to: '/quotations/new', labelKey: 'newQuotation', icon: ScrollText, accent: 'from-blue-500 to-indigo-600', feature: 'quotations' },
  { to: '/invoices/new', labelKey: 'newInvoice', icon: ReceiptIndianRupee, accent: 'from-emerald-400 to-teal-600', feature: 'invoices' },
  { to: '/purchase-orders/new', labelKey: 'newPurchaseOrder', icon: ClipboardList, accent: 'from-violet-400 to-purple-600', feature: 'purchaseOrders' },
  { to: '/proforma-invoices/new', labelKey: 'newProforma', icon: FileCheck2, accent: 'from-teal-400 to-cyan-600', feature: 'proforma' },
  { to: '/delivery-notes/new', labelKey: 'newDeliveryNote', icon: PackageCheck, accent: 'from-orange-400 to-amber-600', feature: 'deliveryNotes' },
  { to: '/credit-notes/new', labelKey: 'newCreditNote', icon: FileMinus, accent: 'from-rose-400 to-pink-600', feature: 'creditNotes' },
  { to: '/receipts/new', labelKey: 'newReceipt', icon: WalletCards, accent: 'from-lime-400 to-emerald-600', feature: 'paymentReceipts' },
];

const visible = (items: NavItem[]) => items.filter((i) => !i.feature || features[i.feature]);

function SidebarContent({ onNavigate, collapsed = false }: { onNavigate?: () => void; collapsed?: boolean }) {
  const { t } = useT();
  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-gradient-to-b from-slate-950 via-[#0b1024] to-indigo-950">
      {/* Ambient brand glows + blueprint grid */}
      <div className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full bg-blue-600/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-20 h-64 w-64 rounded-full bg-violet-600/20 blur-3xl" />
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.08]" />

      <div className={cn('relative flex items-center gap-3 border-b border-white/[0.07] px-4 py-4', collapsed && 'justify-center px-2')}>
        <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-950/60 ring-1 ring-white/25">
          <FileSignature size={21} strokeWidth={2.2} />
          <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-slate-950 bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 truncate font-display text-[15px] font-bold leading-tight text-white">
              QuoteBill
              <Sparkles size={12} className="text-amber-300" />
            </p>
            <p className="truncate text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">{t('quotationStudio')}</p>
          </div>
        )}
      </div>

      <nav className="relative flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-4">
        {navGroups.map(({ labelKey, items }) => {
          const visibleItems = visible(items);
          if (visibleItems.length === 0) return null;
          return (
          <div key={labelKey}>
            {!collapsed && (
              <div className="flex items-center gap-2 px-2.5 pb-1.5 pt-4">
                <span className="h-1 w-1 rounded-full bg-gradient-to-r from-sky-400 to-violet-400 shadow-[0_0_6px_rgba(129,140,248,0.9)]" />
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">{t(labelKey)}</p>
                <span className="h-px flex-1 bg-gradient-to-r from-white/[0.09] to-transparent" />
              </div>
            )}
            {visibleItems.map(({ to, labelKey: itemKey, icon: Icon, accent }) => {
              const itemLabel = t(itemKey);
              return (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={onNavigate}
                title={collapsed ? itemLabel : undefined}
                className={({ isActive }) =>
                  cn(
                    'group relative mb-0.5 flex items-center gap-3 rounded-xl px-2 py-1.5 text-[13px] font-medium transition-all duration-200',
                    collapsed && 'justify-center px-0',
                    isActive
                      ? 'bg-white/[0.07] text-white shadow-[0_6px_20px_-12px_rgba(0,0,0,0.9)] ring-1 ring-white/10'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      aria-hidden
                      className={cn(
                        'absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full bg-gradient-to-b from-sky-400 via-indigo-400 to-violet-500 transition-all duration-300',
                        isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-40',
                      )}
                    />
                    <span
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ring-1 ring-inset transition-all duration-200',
                        isActive
                          ? cn('bg-gradient-to-br text-white shadow-md ring-white/25', accent)
                          : cn(
                              'bg-white/[0.04] text-slate-400 ring-white/[0.06]',
                              'group-hover:-translate-y-0.5 group-hover:bg-gradient-to-br group-hover:text-white group-hover:ring-white/15 group-hover:shadow-md',
                              accent,
                            ),
                      )}
                    >
                      <Icon size={16} strokeWidth={isActive ? 2.4 : 2} />
                    </span>
                    {!collapsed && <span className="truncate">{itemLabel}</span>}
                    {!collapsed && (
                      <ArrowUpRight
                        size={13}
                        className={cn(
                          'ml-auto shrink-0 transition-all duration-200',
                          isActive
                            ? 'text-white/50'
                            : 'text-transparent group-hover:translate-x-0.5 group-hover:text-slate-500',
                        )}
                      />
                    )}
                  </>
                )}
              </NavLink>
              );
            })}
          </div>
          );
        })}
      </nav>

      <div className={cn('relative border-t border-white/[0.08] px-3 py-3', collapsed && 'px-2')}>
        <SyncStatus collapsed={collapsed} />
      </div>
    </div>
  );
}

function SyncStatus({ collapsed }: { collapsed?: boolean }) {
  const online = useOnline();
  const pending = useQuery({
    queryKey: ['offline', 'count'],
    queryFn: queuedCount,
    refetchInterval: 30_000,
  });
  const queued = pending.data ?? 0;
  const label = online
    ? queued > 0
      ? `Online · ${queued} queued for sync`
      : 'Online · Synced'
    : `Offline${queued > 0 ? ` · ${queued} draft${queued === 1 ? '' : 's'} queued` : ''}`;

  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] px-2.5 py-2 text-xs font-medium',
        collapsed && 'justify-center border-0 bg-transparent px-0',
        online ? 'text-emerald-400' : 'text-amber-400',
      )}
      title={label}
    >
      <span className="relative flex h-2 w-2 shrink-0">
        {online && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />}
        <span className={cn('relative inline-flex h-2 w-2 rounded-full', online ? 'bg-emerald-400' : 'bg-amber-400')} />
      </span>
      {online ? <Wifi size={14} className="shrink-0" /> : <WifiOff size={14} className="shrink-0" />}
      {!collapsed && <span className="truncate">{label}</span>}
    </div>
  );
}

function QuickCreate() {
  const navigate = useNavigate();
  const { t } = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="group flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 px-3.5 py-2 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 ring-1 ring-white/15 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-indigo-600/30 active:scale-95">
          <Sparkles size={15} className="transition-transform duration-300 group-hover:rotate-12" />
          <span className="hidden sm:inline">{t('create')}</span>
          <ChevronDown size={13} className="opacity-80" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60">
        <DropdownMenuLabel>{t('create')}</DropdownMenuLabel>
        {visible(quickCreate).map(({ to, labelKey, icon: Icon, accent }) => (
          <DropdownMenuItem key={to} onSelect={() => navigate(to)} className="group">
            <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm', accent)}>
              <Icon size={14} />
            </span>
            <span className="flex-1">{t(labelKey)}</span>
            <ArrowUpRight size={13} className="text-slate-300 opacity-0 transition-opacity group-focus:opacity-100 dark:text-slate-600" />
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/customers?new=1')} className="group">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 text-white shadow-sm">
            <UsersRound size={14} />
          </span>
          <span className="flex-1">{t('newCustomer')}</span>
          <ArrowUpRight size={13} className="text-slate-300 opacity-0 transition-opacity group-focus:opacity-100 dark:text-slate-600" />
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/products?new=1')} className="group">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-400 to-violet-600 text-white shadow-sm">
            <Boxes size={14} />
          </span>
          <span className="flex-1">{t('newProduct')}</span>
          <ArrowUpRight size={13} className="text-slate-300 opacity-0 transition-opacity group-focus:opacity-100 dark:text-slate-600" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Topbar() {
  const { theme, setTheme, sidebarOpen, toggleSidebar } = useUi();
  const { t, lang, setLang } = useT();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: unread } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    refetchInterval: 60_000,
  });

  const logout = () => {
    const finish = () => {
      try { localStorage.removeItem('auth_token'); } catch { /* ignore */ }
      qc.clear();
      navigate('/login', { replace: true });
    };
    // Revoke the session server-side (bumps tokenVersion), then clear locally.
    api.post('/auth/logout').then(finish, finish);
  };

  return (
    <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-slate-200/60 bg-white/70 px-4 py-2.5 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/60">
      <div className="flex min-w-0 items-center gap-2">
        <button
          aria-label="Open menu"
          className="rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100 md:hidden"
          onClick={() => useUi.getState().setMobileNav(true)}
        >
          <Menu size={20} />
        </button>
        <button
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          onClick={toggleSidebar}
          className="hidden rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 md:flex"
        >
          {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
        </button>
        <button
          onClick={() => navigate('/search')}
          className="group hidden items-center gap-2 rounded-full border border-slate-200 bg-slate-100/70 px-3.5 py-2 text-xs font-medium text-slate-500 transition-all duration-200 hover:border-blue-300 hover:bg-white hover:text-slate-700 hover:shadow-sm dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400 dark:hover:border-blue-600/50 dark:hover:bg-slate-900 dark:hover:text-slate-200 sm:flex"
        >
          <Search size={14} className="text-slate-400 transition-colors group-hover:text-blue-500" />
          {t('searchEverything')}
          <kbd className="ml-4 flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500">
            <Command size={9} /> K
          </kbd>
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <QuickCreate />
        <button
          aria-label="Notifications"
          onClick={() => navigate('/notifications')}
          className="relative rounded-xl border border-transparent p-2.5 text-slate-500 transition-all duration-200 hover:border-slate-200 hover:bg-white hover:text-slate-800 hover:shadow-sm dark:text-slate-400 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <BellRing size={18} />
          {(unread?.count ?? 0) > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-br from-red-500 to-rose-600 px-0.5 text-[9px] font-bold text-white shadow-md shadow-red-500/40">
              {unread!.count > 99 ? '99+' : unread!.count}
            </span>
          )}
        </button>
        <button
          aria-label="Toggle language"
          title={lang === 'EN' ? 'हिन्दी में बदलें' : 'Switch to English'}
          onClick={() => setLang(lang === 'EN' ? 'HI' : 'EN')}
          className="rounded-xl border border-transparent p-2.5 text-slate-500 transition-all duration-200 hover:border-slate-200 hover:bg-white hover:text-slate-800 hover:shadow-sm dark:text-slate-400 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <Languages size={18} />
        </button>
        <button
          aria-label="Toggle theme"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="rounded-xl border border-transparent p-2.5 text-slate-500 transition-all duration-200 hover:border-slate-200 hover:bg-white hover:text-slate-800 hover:shadow-sm dark:text-slate-400 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <div className="mx-1 hidden h-6 w-px bg-gradient-to-b from-transparent via-slate-200 to-transparent dark:via-slate-800 sm:block" />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="group flex items-center gap-2 rounded-full p-1 pr-2 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/25 ring-2 ring-white/70 transition-transform duration-200 group-hover:scale-105 dark:ring-slate-900">
                <UserRound size={15} />
              </span>
              <span className="hidden text-left sm:block">
                <span className="block text-xs font-semibold leading-tight text-slate-700 dark:text-slate-200">{t('owner')}</span>
                <span className="block text-[10px] leading-tight text-slate-400">{t('businessAccount')}</span>
              </span>
              <ChevronDown size={14} className="hidden text-slate-400 transition-transform duration-200 group-data-[state=open]:rotate-180 sm:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-52">
            <DropdownMenuLabel>{t('account')}</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => navigate('/company')}>
              <Landmark size={15} className="text-blue-500" /> {t('companyProfile')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate('/company?section=pdf')}>
              <Palette size={15} className="text-fuchsia-500" /> {t('pdfTemplates')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate('/settings')}>
              <Settings2 size={15} className="text-slate-500" /> {t('settings')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={logout}
              className="text-red-600 focus:bg-red-50 focus:text-red-700 dark:text-red-400 dark:focus:bg-red-500/10 dark:focus:text-red-300"
            >
              <LogOut size={15} /> {t('logOut')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

export default function DashboardLayout() {
  const { mobileNav, setMobileNav, theme, sidebarOpen } = useUi();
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
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-white/[0.06] shadow-2xl shadow-slate-950/20 transition-[width] duration-300 ease-smooth md:flex',
          sidebarOpen ? 'w-64' : 'w-[76px]',
        )}
      >
        <SidebarContent collapsed={!sidebarOpen} />
      </aside>

      {/* Mobile drawer */}
      {mobileNav && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-950/60 backdrop-blur-sm" onClick={() => setMobileNav(false)} />
          <aside className="absolute left-0 top-0 flex h-full w-72 animate-fade-in flex-col shadow-2xl shadow-slate-950/50">
            <button
              aria-label="Close menu"
              onClick={() => setMobileNav(false)}
              className="absolute right-3 top-4 z-10 rounded-full p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X size={18} />
            </button>
            <SidebarContent onNavigate={() => setMobileNav(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main key={location.pathname} className="mx-auto w-full max-w-[1400px] flex-1 animate-fade-up p-4 md:p-7">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
