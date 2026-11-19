import { create } from 'zustand';

interface UiState {
  sidebarOpen: boolean;
  mobileNav: boolean;
  theme: 'light' | 'dark';
  toggleSidebar: () => void;
  setMobileNav: (open: boolean) => void;
  setTheme: (t: 'light' | 'dark') => void;
}

function initialTheme(): 'light' | 'dark' {
  try { return localStorage.getItem('theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}

export const useUi = create<UiState>((set) => ({
  sidebarOpen: true,
  mobileNav: false,
  theme: initialTheme(),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setMobileNav: (mobileNav) => set({ mobileNav }),
  setTheme: (theme) => {
    try { localStorage.setItem('theme', theme); } catch { /* ignore */ }
    document.documentElement.classList.toggle('dark', theme === 'dark');
    set({ theme });
  },
}));
