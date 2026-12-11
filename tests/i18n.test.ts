import { en } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';
import {
  DEFAULT_APP_LANGUAGE,
  SUPPORTED_LANGUAGES,
  TRANSLATIONS,
  formatMessage,
  getLocalizedMilkType,
  getLocalizedShift,
  getTranslations,
  isSupportedLanguage,
} from '../src/i18n/index.ts';
import { ta } from '../src/i18n/ta.ts';
import {
  formatCompactDate,
  formatMonthYearLabel,
  formatShortDate,
} from '../src/services/analytics.ts';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (!Object.is(actual, expected)) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
}

function collectLeafEntries(
  obj: unknown,
  prefix = ''
): Array<{ path: string; value: string }> {
  if (typeof obj === 'string') {
    return [{ path: prefix, value: obj }];
  }
  if (Array.isArray(obj)) {
    return obj.flatMap((item, idx) =>
      collectLeafEntries(item, `${prefix}[${idx}]`)
    );
  }
  if (obj && typeof obj === 'object') {
    const entries: Array<{ path: string; value: string }> = [];
    for (const [k, v] of Object.entries(obj)) {
      const nextPrefix = prefix ? `${prefix}.${k}` : k;
      entries.push(...collectLeafEntries(v, nextPrefix));
    }
    return entries;
  }
  throw new Error(`Unexpected non-string leaf at ${prefix}`);
}

function extractPlaceholders(text: string): string[] {
  const matches = text.match(/\{\{(\w+)\}\}/g) ?? [];
  return [...new Set(matches)].sort();
}

// 1. Default and supported language configuration
assertEqual(DEFAULT_APP_LANGUAGE, 'en', 'Default language must be English');
assertEqual(SUPPORTED_LANGUAGES.length, 3, 'Must support exactly 3 languages');
assertEqual(
  JSON.stringify(SUPPORTED_LANGUAGES.map((l) => [l.code, l.nativeLabel])),
  JSON.stringify([
    ['en', 'English'],
    ['ta', 'தமிழ்'],
    ['hi', 'हिन्दी'],
  ]),
  'Native labels mismatch'
);
assertEqual(isSupportedLanguage('en'), true, 'en supported');
assertEqual(isSupportedLanguage('ta'), true, 'ta supported');
assertEqual(isSupportedLanguage('hi'), true, 'hi supported');
assertEqual(isSupportedLanguage('fr'), false, 'fr unsupported');

// 2. Key parity, non-empty strings, and matching {{placeholders}} across en, ta, hi
const enEntries = collectLeafEntries(en);
const taEntries = collectLeafEntries(ta);
const hiEntries = collectLeafEntries(hi);

assertEqual(taEntries.length, enEntries.length, 'Tamil translation key count mismatch');
assertEqual(hiEntries.length, enEntries.length, 'Hindi translation key count mismatch');

const taMap = new Map(taEntries.map((e) => [e.path, e.value]));
const hiMap = new Map(hiEntries.map((e) => [e.path, e.value]));

for (const { path, value: enVal } of enEntries) {
  assert(enVal.trim().length > 0, `Empty English translation at ${path}`);

  const taVal = taMap.get(path);
  const hiVal = hiMap.get(path);
  if (typeof taVal !== 'string' || taVal.trim().length === 0) {
    throw new Error(`Missing or empty Tamil key: ${path}`);
  }
  if (typeof hiVal !== 'string' || hiVal.trim().length === 0) {
    throw new Error(`Missing or empty Hindi key: ${path}`);
  }

  const enVars = extractPlaceholders(enVal).join(',');
  assertEqual(extractPlaceholders(taVal).join(','), enVars, `Tamil placeholder mismatch at ${path}`);
  assertEqual(extractPlaceholders(hiVal).join(','), enVars, `Hindi placeholder mismatch at ${path}`);
}

// 3. Localized months length and date helpers
for (const lang of ['en', 'ta', 'hi'] as const) {
  const dict = getTranslations(lang);
  assertEqual(dict.monthsShort.length, 12, `Expected 12 short months for ${lang}`);
  assert(formatShortDate('2026-12-08', dict.monthsShort).includes('2026'), `${lang} short date`);
  assert(formatCompactDate('2026-12-08', dict.monthsShort).startsWith('8 '), `${lang} compact date`);
  assert(formatMonthYearLabel('2026-12', dict.monthsShort).includes('2026'), `${lang} month year`);
}

// 4. Unicode verification & domain display mapping (stored values remain untranslated)
assertEqual(getLocalizedShift('Morning', TRANSLATIONS.ta), 'காலை', 'Tamil Morning');
assertEqual(getLocalizedShift('Evening', TRANSLATIONS.hi), 'शाम', 'Hindi Evening');
assertEqual(getLocalizedMilkType('Cow', TRANSLATIONS.ta), 'பசு', 'Tamil Cow');
assertEqual(getLocalizedMilkType('Buffalo', TRANSLATIONS.hi), 'भैंस', 'Hindi Buffalo');
assertEqual(
  formatMessage(TRANSLATIONS.ta.home.greeting, { name: 'Kavi' }),
  'வணக்கம், Kavi!',
  'Tamil formatted greeting'
);
assertEqual(
  formatMessage(TRANSLATIONS.hi.home.greeting, { name: 'Kavi' }),
  'नमस्ते, Kavi!',
  'Hindi formatted greeting'
);

console.log(`ALL_I18N_TESTS_PASSED (keys per language=${enEntries.length})`);
