import { Dimensions, Platform } from 'react-native';

export const Palette = {
  // Primary Blue System
  primary: '#1565C0',
  primaryDark: '#0D47A1',
  primaryLight: '#1E88E5',
  primaryTint: '#EBF4FF',
  primaryTintBorder: '#BFD9FA',

  // Surfaces & Backgrounds
  background: '#F5F8FC',
  surface: '#FFFFFF',
  surfaceMuted: '#F0F5FB',

  // Soft Green (Sync & Earnings)
  success: '#2E7D32',
  successLight: '#43A047',
  successTint: '#E8F5E9',
  successBorder: '#B9E2BD',

  // Semantic Accents
  warning: '#B26A00',
  warningTint: '#FFF6E5',
  warningBorder: '#F5D399',
  danger: '#C62828',
  dangerTint: '#FDECEC',
  dangerBorder: '#F5BDBD',

  // Text & Borders
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#DCE6F2',
  borderStrong: '#C5D5EA',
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
