import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useColorScheme } from 'react-native';

import {
  getPaletteForScheme,
  type ColorPalette,
  type ResolvedColorScheme,
  type ThemeMode,
} from '@/constants/theme';
import {
  loadThemeModePreference,
  saveThemeModePreference,
} from '@/services/themeStorage';

interface ThemeContextValue {
  themeMode: ThemeMode;
  colorScheme: ResolvedColorScheme;
  isDark: boolean;
  palette: ColorPalette;
  isThemeLoaded: boolean;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const [isThemeLoaded, setIsThemeLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadThemeModePreference()
      .then((loaded) => {
        if (!cancelled) {
          setThemeModeState(loaded);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsThemeLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const setThemeMode = useCallback(async (mode: ThemeMode) => {
    setThemeModeState(mode);
    await saveThemeModePreference(mode);
  }, []);

  const colorScheme: ResolvedColorScheme =
    themeMode === 'system'
      ? systemScheme === 'dark'
        ? 'dark'
        : 'light'
      : themeMode;

  const palette = useMemo(
    () => getPaletteForScheme(colorScheme),
    [colorScheme]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeMode,
      colorScheme,
      isDark: colorScheme === 'dark',
      palette,
      isThemeLoaded,
      setThemeMode,
    }),
    [themeMode, colorScheme, palette, isThemeLoaded, setThemeMode]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
