import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  DEFAULT_APP_LANGUAGE,
  SUPPORTED_LANGUAGES,
  formatMessage,
  getLanguageOption,
  getTranslations,
  type AppLanguage,
  type LanguageOption,
  type TranslationDictionary,
} from '@/i18n';
import {
  loadLanguagePreference,
  saveLanguagePreference,
} from '@/services/languageStorage';

interface LanguageContextValue {
  language: AppLanguage;
  languageOption: LanguageOption;
  supportedLanguages: readonly LanguageOption[];
  isLanguageLoaded: boolean;
  t: TranslationDictionary;
  format: (template: string, vars?: Record<string, string | number>) => string;
  setLanguage: (nextLanguage: AppLanguage) => Promise<void>;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(DEFAULT_APP_LANGUAGE);
  const [isLanguageLoaded, setIsLanguageLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadLanguagePreference()
      .then((loaded) => {
        if (!cancelled) {
          setLanguageState(loaded);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLanguageLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const setLanguage = useCallback(async (nextLanguage: AppLanguage) => {
    setLanguageState(nextLanguage);
    await saveLanguagePreference(nextLanguage);
  }, []);

  const t = useMemo(() => getTranslations(language), [language]);
  const languageOption = useMemo(() => getLanguageOption(language), [language]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      languageOption,
      supportedLanguages: SUPPORTED_LANGUAGES,
      isLanguageLoaded,
      t,
      format: formatMessage,
      setLanguage,
    }),
    [language, languageOption, isLanguageLoaded, t, setLanguage]
  );

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
