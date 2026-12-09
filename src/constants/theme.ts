import { Dimensions, Platform } from 'react-native';

export const Palette = {
  // Primary Blue System
  primary: '#1769C4',
  primaryDark: '#0F4C97',
  primaryLight: '#2A85E8',
  primaryTint: '#E8F2FE',
  primaryTintBorder: '#C5DDFC',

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
} as const;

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
