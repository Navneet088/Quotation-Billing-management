import { Menu, Moon, Sun } from 'lucide-react';
import { useUi } from '@/store/ui';

export default function Navbar() {
  const { toggleSidebar, theme, setTheme } = useUi();
  return (
    <header className="no-print flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
      <button aria-label="Toggle sidebar" onClick={toggleSidebar}><Menu size={20} /></button>
      <button aria-label="Toggle theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
        {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
      </button>
    </header>
  );
}
