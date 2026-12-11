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

let memoryFallbackLanguage: AppLanguage = DEFAULT_APP_LANGUAGE;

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

export async function loadLanguagePreference(): Promise<AppLanguage> {
  try {
    if (Platform.OS === 'web') {
      const store = getWebLocalStorage();
      const raw = store?.getItem(LANGUAGE_STORAGE_KEY) ?? memoryFallbackLanguage;
      return isSupportedLanguage(raw) ? raw : DEFAULT_APP_LANGUAGE;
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
    // Fall back safely to default language if storage cannot be read.
  }

  return memoryFallbackLanguage;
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
