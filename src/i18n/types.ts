export type AppLanguage = 'en' | 'ta' | 'hi';

export interface LanguageOption {
  code: AppLanguage;
  nativeLabel: string;
  englishName: string;
}

export const DEFAULT_APP_LANGUAGE: AppLanguage = 'en';

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'en', nativeLabel: 'English', englishName: 'English' },
  { code: 'ta', nativeLabel: 'தமிழ்', englishName: 'Tamil' },
  { code: 'hi', nativeLabel: 'हिन्दी', englishName: 'Hindi' },
] as const;

export function isSupportedLanguage(value: unknown): value is AppLanguage {
  return value === 'en' || value === 'ta' || value === 'hi';
}

export type WidenStrings<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? readonly WidenStrings<U>[]
    : T extends object
      ? { readonly [K in keyof T]: WidenStrings<T[K]> }
      : T;
