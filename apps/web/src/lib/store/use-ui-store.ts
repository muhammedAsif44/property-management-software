import { create } from 'zustand';
import { Language } from '../i18n/translations';
import { Theme } from '../theme/theme-context';

interface UiState {
  theme: Theme;
  language: Language;
  resolvedTheme: 'light' | 'dark';
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  setTheme: (theme: Theme) => void;
  setLanguage: (lang: Language) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileNavOpen: (open: boolean) => void;
}

export const useUiStore = create<UiState>((set) => ({
  theme: 'light',
  language: 'en',
  resolvedTheme: 'light',
  sidebarCollapsed: false,
  mobileNavOpen: false,

  setTheme: (theme) => set({ theme }),
  setLanguage: (language) => set({ language }),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
}));
