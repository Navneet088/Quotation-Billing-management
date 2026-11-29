import { create } from 'zustand';

interface UiState {
  sidebarOpen: boolean;
  theme: 'light' | 'dark';
  toggleSidebar: () => void;
  setTheme: (t: 'light' | 'dark') => void;
}

function initialTheme(): 'light' | 'dark' {
  try { return localStorage.getItem('theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}

export const useUi = create<UiState>((set) => ({
  sidebarOpen: true,
  theme: initialTheme(),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setTheme: (theme) => {
    try { localStorage.setItem('theme', theme); } catch { /* ignore */ }
    document.documentElement.classList.toggle('dark', theme === 'dark');
    set({ theme });
  },
}));
