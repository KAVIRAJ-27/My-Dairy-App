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
  clearLanguagePreference,
  loadStoredLanguagePreference,
  saveLanguagePreference,
} from '@/services/languageStorage';

interface LanguageContextValue {
  language: AppLanguage;
  languageOption: LanguageOption;
  supportedLanguages: readonly LanguageOption[];
  isLanguageLoaded: boolean;
  hasSelectedLanguage: boolean;
  t: TranslationDictionary;
  format: (template: string, vars?: Record<string, string | number>) => string;
  setLanguage: (nextLanguage: AppLanguage) => Promise<void>;
  resetLanguageSelection: () => Promise<void>;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(DEFAULT_APP_LANGUAGE);
  const [hasSelectedLanguage, setHasSelectedLanguage] = useState(false);
  const [isLanguageLoaded, setIsLanguageLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadStoredLanguagePreference()
      .then((stored) => {
        if (!cancelled) {
          if (stored !== null) {
            setLanguageState(stored);
            setHasSelectedLanguage(true);
          } else {
            setLanguageState(DEFAULT_APP_LANGUAGE);
            setHasSelectedLanguage(false);
          }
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
    setHasSelectedLanguage(true);
    await saveLanguagePreference(nextLanguage);
  }, []);

  const resetLanguageSelection = useCallback(async () => {
    setHasSelectedLanguage(false);
    setLanguageState(DEFAULT_APP_LANGUAGE);
    await clearLanguagePreference();
  }, []);

  const t = useMemo(() => getTranslations(language), [language]);
  const languageOption = useMemo(() => getLanguageOption(language), [language]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      languageOption,
      supportedLanguages: SUPPORTED_LANGUAGES,
      isLanguageLoaded,
      hasSelectedLanguage,
      t,
      format: formatMessage,
      setLanguage,
      resetLanguageSelection,
    }),
    [
      language,
      languageOption,
      isLanguageLoaded,
      hasSelectedLanguage,
      t,
      setLanguage,
      resetLanguageSelection,
    ]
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
