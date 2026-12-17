import { useSyncExternalStore } from 'react';

/** Languages the backend localises messages into (Accept-Language). */
export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ml', label: 'മലയാളം' },
  { code: 'kn', label: 'ಕನ್ನಡ' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'ta', label: 'தமிழ்' },
  { code: 'te', label: 'తెలుగు' },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]['code'];

const KEY = 'emotalker_admin_lang';
const listeners = new Set<() => void>();

function isLanguage(v: string | null): v is LanguageCode {
  return LANGUAGES.some((l) => l.code === v);
}

let current: LanguageCode = (() => {
  try {
    const v = localStorage.getItem(KEY);
    return isLanguage(v) ? v : 'en';
  } catch {
    return 'en';
  }
})();

export function getLanguage(): LanguageCode {
  return current;
}

export function setLanguage(code: LanguageCode) {
  current = code;
  try {
    localStorage.setItem(KEY, code);
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((l) => l());
}

export function useLanguage(): LanguageCode {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

export function languageLabel(code: string | null | undefined): string {
  return LANGUAGES.find((l) => l.code === code)?.label ?? (code || '—');
}
