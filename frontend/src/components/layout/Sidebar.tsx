import { NavLink } from 'react-router-dom';
import {
  Building2,
  LayoutDashboard,
  LucideIcon,
  FileText,
  Users
} from 'lucide-react';
import { useUi } from '@/store/ui';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/company', label: 'Company Profile', icon: Building2 },
  { to: '/credit-notes', label: 'Credit Notes', icon: FileText },
  { to: '/customers', label: 'Customers', icon: Users },
];

export default function Sidebar() {
  const open = useUi((s) => s.sidebarOpen);

  return (
    <aside className={`no-print ${open ? 'w-60' : 'w-0 overflow-hidden'} shrink-0 border-r border-slate-200 bg-white transition-all dark:border-slate-700 dark:bg-slate-800`}>
      <div className="px-4 py-5 text-lg font-semibold">
        QuoteBill
      </div>

      <nav className="space-y-1 px-2">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-md px-3 py-2 text-sm ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-700'
              }`
            }
          >
            <Icon size={18} />
            {label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}