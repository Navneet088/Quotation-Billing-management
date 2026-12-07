import { create } from 'zustand';
import en from '../i18n/en.json';
import hi from '../i18n/hi.json';

export type Lang = 'EN' | 'HI';

/**
 * All user-facing strings live in src/i18n/en.json and hi.json so translators
 * can work without touching code. English is the source of truth; Hindi must
 * provide the same keys.
 */
const EN = en;
const HI: Record<keyof typeof EN, string> = hi;

export type TranslationKey = keyof typeof EN;

const DICTIONARIES: Record<Lang, Record<TranslationKey, string>> = { EN, HI };

export function translate(lang: Lang, key: TranslationKey): string {
  return DICTIONARIES[lang][key] ?? EN[key];
}

function initialLang(): Lang {
  try {
    const stored = localStorage.getItem('ui_language');
    if (stored === 'HI' || stored === 'EN') return stored;
  } catch { /* storage unavailable */ }
  return 'EN';
}

interface LanguageState {
  lang: Lang;
  setLang: (lang: Lang) => void;
}

export const useLanguage = create<LanguageState>((set) => ({
  lang: initialLang(),
  setLang: (lang) => {
    try { localStorage.setItem('ui_language', lang); } catch { /* ignore */ }
    document.documentElement.lang = lang === 'HI' ? 'hi' : 'en';
    set({ lang });
  },
}));

/** Convenience hook: current language, setter and a typed translator. */
export function useT() {
  const lang = useLanguage((s) => s.lang);
  const setLang = useLanguage((s) => s.setLang);
  return {
    lang,
    setLang,
    t: (key: TranslationKey) => translate(lang, key),
  };
}
