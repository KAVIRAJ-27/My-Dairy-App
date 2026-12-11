import type { SupportedStorage } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: 'com.mydairy.app.supabase.auth',
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

// Android SecureStore enforces a ~2048-byte limit per key; chunking allows
// full Supabase session JWTs + Google user metadata to persist safely.
const CHUNK_SIZE = 1800;

// Fallback memory store during SSR/Node static rendering; on browser tabs we use
// sessionStorage so PKCE code verifiers survive Google OAuth redirects without
// leaving tokens persisted across closed browser sessions.
const webMemoryStorage = new Map<string, string>();

function getBrowserSessionStorage(): Storage | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return null;
  }
  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function sanitizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function isNativeSecureStoreAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

async function deleteChunks(safeKey: string): Promise<void> {
  const countRaw = await SecureStore.getItemAsync(
    `${safeKey}__count`,
    SECURE_STORE_OPTIONS
  );
  const count = countRaw ? Number.parseInt(countRaw, 10) : 0;

  if (Number.isFinite(count) && count > 0) {
    for (let i = 0; i < count; i += 1) {
      await SecureStore.deleteItemAsync(
        `${safeKey}__chunk_${i}`,
        SECURE_STORE_OPTIONS
      );
    }
  }

  await SecureStore.deleteItemAsync(`${safeKey}__count`, SECURE_STORE_OPTIONS);
  await SecureStore.deleteItemAsync(safeKey, SECURE_STORE_OPTIONS);
}

/**
 * Encrypted SecureStore adapter compatible with `@supabase/supabase-js` `auth.storage`.
 */
export const supabaseSecureStorage: SupportedStorage = {
  async getItem(key: string): Promise<string | null> {
    const safeKey = sanitizeKey(key);
    const nativeAvailable = await isNativeSecureStoreAvailable();
    if (!nativeAvailable) {
      const browserStore = getBrowserSessionStorage();
      if (browserStore) {
        return browserStore.getItem(safeKey);
      }
      return webMemoryStorage.get(safeKey) ?? null;
    }

    const countRaw = await SecureStore.getItemAsync(
      `${safeKey}__count`,
      SECURE_STORE_OPTIONS
    );

    if (!countRaw) {
      return SecureStore.getItemAsync(safeKey, SECURE_STORE_OPTIONS);
    }

    const count = Number.parseInt(countRaw, 10);
    if (!Number.isFinite(count) || count <= 0) {
      return null;
    }

    const parts: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const chunk = await SecureStore.getItemAsync(
        `${safeKey}__chunk_${i}`,
        SECURE_STORE_OPTIONS
      );
      if (chunk === null) {
        return null;
      }
      parts.push(chunk);
    }

    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    const safeKey = sanitizeKey(key);
    const nativeAvailable = await isNativeSecureStoreAvailable();
    if (!nativeAvailable) {
      const browserStore = getBrowserSessionStorage();
      if (browserStore) {
        browserStore.setItem(safeKey, value);
      } else {
        webMemoryStorage.set(safeKey, value);
      }
      return;
    }

    await deleteChunks(safeKey);

    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(safeKey, value, SECURE_STORE_OPTIONS);
      return;
    }

    const chunks: string[] = [];
    for (let offset = 0; offset < value.length; offset += CHUNK_SIZE) {
      chunks.push(value.slice(offset, offset + CHUNK_SIZE));
    }

    for (let i = 0; i < chunks.length; i += 1) {
      await SecureStore.setItemAsync(
        `${safeKey}__chunk_${i}`,
        chunks[i],
        SECURE_STORE_OPTIONS
      );
    }

    await SecureStore.setItemAsync(
      `${safeKey}__count`,
      String(chunks.length),
      SECURE_STORE_OPTIONS
    );
  },

  async removeItem(key: string): Promise<void> {
    const safeKey = sanitizeKey(key);
    webMemoryStorage.delete(safeKey);
    const browserStore = getBrowserSessionStorage();
    if (browserStore) {
      browserStore.removeItem(safeKey);
    }

    const nativeAvailable = await isNativeSecureStoreAvailable();
    if (!nativeAvailable) {
      return;
    }

    try {
      await deleteChunks(safeKey);
    } catch {
      // Ignore cleanup errors when key is already absent.
    }
  },
};
