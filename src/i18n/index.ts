import { en, type TranslationDictionary } from './en.ts';
import { hi } from './hi.ts';
import { ta } from './ta.ts';
import {
  DEFAULT_APP_LANGUAGE,
  SUPPORTED_LANGUAGES,
  isSupportedLanguage,
  type AppLanguage,
  type LanguageOption,
} from './types.ts';
import type { MilkShift, MilkType } from '../types/dairy.ts';

export { DEFAULT_APP_LANGUAGE, SUPPORTED_LANGUAGES, isSupportedLanguage };
export type { AppLanguage, LanguageOption, TranslationDictionary };

export const TRANSLATIONS: Record<AppLanguage, TranslationDictionary> = {
  en,
  ta,
  hi,
};

export function getTranslations(language: AppLanguage): TranslationDictionary {
  return TRANSLATIONS[language] ?? TRANSLATIONS[DEFAULT_APP_LANGUAGE];
}

export function getLanguageOption(language: AppLanguage): LanguageOption {
  return (
    SUPPORTED_LANGUAGES.find((opt) => opt.code === language) ??
    SUPPORTED_LANGUAGES[0]
  );
}

export function formatMessage(
  template: string,
  vars?: Record<string, string | number>
): string {
  if (!vars) {
    return template;
  }
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const val = vars[key];
    return val !== undefined ? String(val) : '';
  });
}

export function getLocalizedShift(
  shift: MilkShift,
  t: TranslationDictionary
): string {
  return t.shifts[shift] ?? shift;
}

export function getLocalizedMilkType(
  milkType: MilkType,
  t: TranslationDictionary
): string {
  return t.milkTypes[milkType] ?? milkType;
}

export function formatLocalizedShortDate(
  isoDate: string,
  t: TranslationDictionary
): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) {
    return isoDate;
  }
  const [year, month, day] = parts;
  const monthIdx = Number(month) - 1;
  const monthLabel = t.monthsShort[monthIdx] ?? month;
  return `${Number(day)} ${monthLabel} ${year}`;
}

export function formatLocalizedCompactDate(
  isoDate: string,
  t: TranslationDictionary
): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) {
    return isoDate;
  }
  const [, month, day] = parts;
  const monthIdx = Number(month) - 1;
  const monthLabel = t.monthsShort[monthIdx] ?? month;
  return `${Number(day)} ${monthLabel}`;
}

export function formatLocalizedMonthYear(
  yearMonth: string,
  t: TranslationDictionary
): string {
  const [year, month] = yearMonth.split('-');
  const monthIdx = Number(month) - 1;
  const monthLabel = t.monthsShort[monthIdx] ?? month ?? '';
  return `${monthLabel} ${year ?? ''}`.trim();
}

export function formatLocalizedCompactMonth(
  yearMonth: string,
  t: TranslationDictionary
): string {
  const [, month] = yearMonth.split('-');
  const monthIdx = Number(month) - 1;
  return t.monthsShort[monthIdx] ?? month ?? yearMonth;
}
