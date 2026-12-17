import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import {
  DEFAULT_APP_LANGUAGE,
  isSupportedLanguage,
  type AppLanguage,
} from '@/i18n/types';

const LANGUAGE_STORAGE_KEY = 'my_dairy_selected_language';
const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: 'com.mydairy.app.preferences',
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let memoryFallbackLanguage: AppLanguage | null = null;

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

/**
 * Loads the explicitly persisted language preference, returning `null` if the
 * user has not chosen a language yet (fresh install or cleared preference).
 */
export async function loadStoredLanguagePreference(): Promise<AppLanguage | null> {
  try {
    if (Platform.OS === 'web') {
      const store = getWebLocalStorage();
      const raw = store?.getItem(LANGUAGE_STORAGE_KEY) ?? null;
      if (isSupportedLanguage(raw)) {
        memoryFallbackLanguage = raw;
        return raw;
      }
      return memoryFallbackLanguage;
    }

    if (await canUseNativeSecureStore()) {
      const stored = await SecureStore.getItemAsync(
        LANGUAGE_STORAGE_KEY,
        SECURE_STORE_OPTIONS
      );
      if (isSupportedLanguage(stored)) {
        memoryFallbackLanguage = stored;
        return stored;
      }
    }
  } catch {
    // Fall back safely when storage cannot be read.
  }

  return memoryFallbackLanguage;
}

export async function loadLanguagePreference(): Promise<AppLanguage> {
  const stored = await loadStoredLanguagePreference();
  return stored ?? DEFAULT_APP_LANGUAGE;
}

export async function saveLanguagePreference(language: AppLanguage): Promise<void> {
  memoryFallbackLanguage = language;

  try {
    if (Platform.OS === 'web') {
      const store = getWebLocalStorage();
      store?.setItem(LANGUAGE_STORAGE_KEY, language);
      return;
    }

    if (await canUseNativeSecureStore()) {
      await SecureStore.setItemAsync(
        LANGUAGE_STORAGE_KEY,
        language,
        SECURE_STORE_OPTIONS
      );
    }
  } catch {
    // Keep runtime preference in memory even if secure storage write fails.
  }
}

export async function clearLanguagePreference(): Promise<void> {
  memoryFallbackLanguage = null;

  try {
    if (Platform.OS === 'web') {
      const store = getWebLocalStorage();
      store?.removeItem(LANGUAGE_STORAGE_KEY);
      return;
    }

    if (await canUseNativeSecureStore()) {
      await SecureStore.deleteItemAsync(
        LANGUAGE_STORAGE_KEY,
        SECURE_STORE_OPTIONS
      );
    }
  } catch {
    // Ignore delete failures when storage is unavailable.
  }
}
