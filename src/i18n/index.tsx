import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import en from './en.json';
import tr from './tr.json';
import type { Locale } from '../types/pdf';

type Dict = typeof en;

const DICTS: Record<Locale, Dict> = { en, tr };
const STORAGE_KEY = 'pagery.locale';

function getInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'tr') return saved;
  } catch {
    // ignore storage access errors
  }
  return 'en';
}

function lookup(dict: Dict, key: string): string {
  const parts = key.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof current === 'string' ? current : key;
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);

  useEffect(() => {
    if (!isTauri()) return;
    invoke('set_menu_language', { labels: DICTS[locale].nativeMenu }).catch((err) => {
      console.error('Failed to update native menu', err);
    });
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let template = lookup(DICTS[locale], key);
      if (template === key && locale !== 'en') {
        template = lookup(DICTS.en, key);
      }
      if (!vars) return template;
      return template.replace(/\{(\w+)\}/g, (_, k) =>
        k in vars ? String(vars[k]) : `{${k}}`,
      );
    },
    [locale],
  );

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
