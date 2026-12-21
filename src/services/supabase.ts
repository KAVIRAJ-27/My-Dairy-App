import 'react-native-url-polyfill/auto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as ExpoCrypto from 'expo-crypto';
import { AppState, Platform } from 'react-native';

import { supabaseSecureStorage } from '@/services/secureStorage';
import type { Database } from '@/types/database';

if (Platform.OS !== 'web') {
  const globalTarget = globalThis as unknown as {
    crypto?: { getRandomValues?: typeof ExpoCrypto.getRandomValues };
  };
  if (!globalTarget.crypto || typeof globalTarget.crypto.getRandomValues !== 'function') {
    globalTarget.crypto = {
      ...(globalTarget.crypto ?? {}),
      getRandomValues: ExpoCrypto.getRandomValues,
    };
  }
}

export const MILK_BILLS_BUCKET = 'milk-bills';

export interface SupabaseConfigStatus {
  url: string;
  isConfigured: boolean;
  missingReason: string | null;
}

function isLocalDevHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]'
  ) {
    return true;
  }
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

function normalizeSupabaseOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.origin;
    }
    if (parsed.protocol === 'http:' && isLocalDevHost(parsed.hostname)) {
      return parsed.origin;
    }
    return '';
  } catch {
    return '';
  }
}

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const rawUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const anonKey =
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    '';

  const lowerUrl = rawUrl.toLowerCase();
  if (
    !rawUrl ||
    lowerUrl.includes('your-project-ref') ||
    lowerUrl.includes('your_project_ref')
  ) {
    return {
      url: '',
      isConfigured: false,
      missingReason:
        'Missing EXPO_PUBLIC_SUPABASE_URL. Add your Supabase project URL to .env.',
    };
  }

  const normalizedOrigin = normalizeSupabaseOrigin(rawUrl);
  if (!normalizedOrigin) {
    return {
      url: '',
      isConfigured: false,
      missingReason:
        'Invalid EXPO_PUBLIC_SUPABASE_URL. Use https://<project-ref>.supabase.co.',
    };
  }

  const lowerKey = anonKey.toLowerCase();
  if (
    !anonKey ||
    lowerKey.includes('your-supabase-') ||
    lowerKey.includes('your_supabase_')
  ) {
    return {
      url: normalizedOrigin,
      isConfigured: false,
      missingReason:
        'Missing EXPO_PUBLIC_SUPABASE_ANON_KEY (or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY) in .env.',
    };
  }

  return {
    url: normalizedOrigin,
    isConfigured: true,
    missingReason: null,
  };
}

function createSupabaseClientIfConfigured(): SupabaseClient<Database> | null {
  const status = getSupabaseConfigStatus();
  if (!status.isConfigured) {
    return null;
  }

  const anonKey =
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    '';

  return createClient<Database>(status.url, anonKey, {
    auth: {
      storage: supabaseSecureStorage,
      storageKey: 'my_dairy_supabase_auth',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
}

export const supabase = createSupabaseClientIfConfigured();

let appStateSubscriptionRegistered = false;

/**
 * Keeps Supabase access tokens refreshed while app is active in foreground.
 */
export function registerSupabaseAppStateRefresh(): void {
  if (!supabase || Platform.OS === 'web' || appStateSubscriptionRegistered) {
    return;
  }

  appStateSubscriptionRegistered = true;
  const client = supabase;

  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      void client.auth.startAutoRefresh();
    } else {
      void client.auth.stopAutoRefresh();
    }
  });
}

/**
 * Builds the canonical per-user Storage path for receipt uploads:
 * `<user-uuid>/<year>/<month>/<receipt-image.jpg>`
 */
export function buildReceiptStoragePath(
  userId: string,
  recordDate: string,
  fileName: string
): string {
  const dateParts = recordDate.split('-');
  const now = new Date();
  const year =
    dateParts[0] && /^\d{4}$/.test(dateParts[0])
      ? dateParts[0]
      : String(now.getFullYear());
  const month =
    dateParts[1] && /^\d{2}$/.test(dateParts[1])
      ? dateParts[1]
      : String(now.getMonth() + 1).padStart(2, '0');

  const safeFile = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${userId}/${year}/${month}/${safeFile}`;
}
