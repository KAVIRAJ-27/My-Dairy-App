import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { isSupportedThemeMode, type ThemeMode } from '@/constants/theme';

const THEME_STORAGE_KEY = 'my_dairy_theme_mode';
const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: 'com.mydairy.app.preferences',
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let memoryFallbackMode: ThemeMode = 'system';

function getWebLocalStorage(): Storage | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

async function canUseNativeSecureStore(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function loadThemeModePreference(): Promise<ThemeMode> {
  try {
    if (Platform.OS === 'web') {
      const store = getWebLocalStorage();
      const raw = store?.getItem(THEME_STORAGE_KEY) ?? null;
      if (isSupportedThemeMode(raw)) {
        memoryFallbackMode = raw;
        return raw;
      }
      return memoryFallbackMode;
    }

    if (await canUseNativeSecureStore()) {
      const stored = await SecureStore.getItemAsync(
        THEME_STORAGE_KEY,
        SECURE_STORE_OPTIONS
      );
      if (isSupportedThemeMode(stored)) {
        memoryFallbackMode = stored;
        return stored;
      }
    }
  } catch {
    // Fall back to default system theme when storage cannot be read.
  }

  return memoryFallbackMode;
}

export async function saveThemeModePreference(mode: ThemeMode): Promise<void> {
  memoryFallbackMode = mode;

  try {
    if (Platform.OS === 'web') {
      const store = getWebLocalStorage();
      store?.setItem(THEME_STORAGE_KEY, mode);
      return;
    }

    if (await canUseNativeSecureStore()) {
      await SecureStore.setItemAsync(
        THEME_STORAGE_KEY,
        mode,
        SECURE_STORE_OPTIONS
      );
    }
  } catch {
    // Keep runtime preference in memory if storage write fails.
  }
}
