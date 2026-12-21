import { Dimensions, Platform } from 'react-native';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedColorScheme = 'light' | 'dark';

export interface ColorPalette {
  // Primary Blue System
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primaryTint: string;
  primaryTintBorder: string;
  headerBg: string;

  // Surfaces & Backgrounds
  background: string;
  surface: string;
  surfaceMuted: string;

  // Soft Green (Sync, Milk & Earnings)
  success: string;
  successLight: string;
  successTint: string;
  successBorder: string;

  // Semantic Accents
  warning: string;
  warningTint: string;
  warningBorder: string;
  danger: string;
  dangerTint: string;
  dangerBorder: string;

  // Text & Borders
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  white: string;
}

export const LightPalette: ColorPalette = {
  // Primary Blue System
  primary: '#1769C4',
  primaryDark: '#0F4C97',
  primaryLight: '#2A85E8',
  primaryTint: '#E8F2FE',
  primaryTintBorder: '#C5DDFC',
  headerBg: '#1769C4',

  // Surfaces & Backgrounds
  background: '#F3F7FC',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF4FB',

  // Soft Green (Sync, Milk & Earnings)
  success: '#1D8A4E',
  successLight: '#29A660',
  successTint: '#E6F6EC',
  successBorder: '#BEE7CD',

  // Semantic Accents
  warning: '#D97706',
  warningTint: '#FFF6E5',
  warningBorder: '#F8D69B',
  danger: '#D32F2F',
  dangerTint: '#FDECEC',
  dangerBorder: '#F7C4C4',

  // Text & Borders
  textPrimary: '#10203A',
  textSecondary: '#475569',
  textMuted: '#6B7A90',
  border: '#E1EAF5',
  borderStrong: '#C7D7EC',
  white: '#FFFFFF',
};

export const DarkPalette: ColorPalette = {
  // Primary Blue System
  primary: '#3B82F6',
  primaryDark: '#93C5FD',
  primaryLight: '#60A5FA',
  primaryTint: '#162844',
  primaryTintBorder: '#264470',
  headerBg: '#0F213F',

  // Surfaces & Backgrounds
  background: '#0B1220',
  surface: '#131D31',
  surfaceMuted: '#1A2740',

  // Soft Green (Sync, Milk & Earnings)
  success: '#34D399',
  successLight: '#10B981',
  successTint: '#0E2E24',
  successBorder: '#1C5743',

  // Semantic Accents
  warning: '#FBBF24',
  warningTint: '#33250C',
  warningBorder: '#6B4C13',
  danger: '#F87171',
  dangerTint: '#35171A',
  dangerBorder: '#6B282E',

  // Text & Borders
  textPrimary: '#F1F5F9',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: '#24344D',
  borderStrong: '#334868',
  white: '#FFFFFF',
};

/** Default light palette kept for static StyleSheet definitions and legacy references. */
export const Palette = LightPalette;

export function getPaletteForScheme(scheme: ResolvedColorScheme): ColorPalette {
  return scheme === 'dark' ? DarkPalette : LightPalette;
}

export function isSupportedThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const Radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const TouchTargets = {
  minHeight: 48,
  buttonHeight: 52,
  tabBarHeight: 68,
} as const;

export const Typography = {
  heroNumber: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700' as const,
    letterSpacing: -0.5,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700' as const,
  },
  sectionTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700' as const,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600' as const,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400' as const,
  },
  bodyMedium: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500' as const,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600' as const,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500' as const,
  },
} as const;

export const CardShadow = Platform.select({
  ios: {
    shadowColor: '#0D47A1',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
  },
  android: {
    elevation: 2,
  },
  default: {
    shadowColor: '#0D47A1',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
  },
});

export const MaxContentWidth = 680;

export function isCompactScreen(): boolean {
  return Dimensions.get('window').width < 360;
}
