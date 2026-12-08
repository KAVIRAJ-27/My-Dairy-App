import 'react-native-url-polyfill/auto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { supabaseSecureStorage } from '@/services/secureStorage';
import type { Database } from '@/types/database';

export const MILK_BILLS_BUCKET = 'milk-bills';

export interface SupabaseConfigStatus {
  url: string;
  isConfigured: boolean;
  missingReason: string | null;
}

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const anonKey =
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    '';

  if (!url || url.includes('your-project-ref')) {
    return {
      url: '',
      isConfigured: false,
      missingReason:
        'Missing EXPO_PUBLIC_SUPABASE_URL. Add your Supabase project URL to .env.',
    };
  }

  if (!anonKey || anonKey.includes('your-supabase-')) {
    return {
      url,
      isConfigured: false,
      missingReason:
        'Missing EXPO_PUBLIC_SUPABASE_ANON_KEY (or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY) in .env.',
    };
  }

  return {
    url,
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
 * Builds the canonical per-user Storage path for Phase 3 receipt uploads:
 * `<user-uuid>/<year>/<month>/<receipt-image.jpg>`
 */
export function buildReceiptStoragePath(
  userId: string,
  recordDate: string,
  fileName: string
): string {
  const dateParts = recordDate.split('-');
  const now = new Date();
  const year = dateParts[0] && /^\d{4}$/.test(dateParts[0])
    ? dateParts[0]
    : String(now.getFullYear());
  const month = dateParts[1] && /^\d{2}$/.test(dateParts[1])
    ? dateParts[1]
    : String(now.getMonth() + 1).padStart(2, '0');

  const safeFile = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${userId}/${year}/${month}/${safeFile}`;
}
