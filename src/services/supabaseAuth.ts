import type { Session, User } from '@supabase/supabase-js';
import * as AuthSession from 'expo-auth-session';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { getSupabaseConfigStatus, supabase } from '@/services/supabase';
import type { AuthActionResult, SupabaseFarmerUser } from '@/types/auth';

WebBrowser.maybeCompleteAuthSession();

export interface CallbackCompletionResult {
  session: Session | null;
  cancelled: boolean;
  error: string | null;
}

const COMPLETED_CACHE_TTL_MS = 60_000;
const inFlightCallbackExchanges = new Map<
  string,
  Promise<CallbackCompletionResult>
>();
const completedCallbackExchanges = new Map<
  string,
  { result: CallbackCompletionResult; timestamp: number }
>();

const GITHUB_PAGES_BASE_PATH = '/My-Dairy-App';

export function getSupabaseRedirectUri(): string {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.origin) {
      const pathname = window.location.pathname || '';
      const base = pathname.startsWith(GITHUB_PAGES_BASE_PATH)
        ? GITHUB_PAGES_BASE_PATH
        : '';
      return `${window.location.origin}${base}/auth/callback`;
    }
    return `https://kaviraj-27.github.io${GITHUB_PAGES_BASE_PATH}/auth/callback`;
  }

  return AuthSession.makeRedirectUri({
    scheme: 'mydairyapp',
    path: 'auth/callback',
    native: 'mydairyapp://auth/callback',
  });
}

export function mapSupabaseUser(user: User | null): SupabaseFarmerUser | null {
  if (!user) {
    return null;
  }

  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const email = user.email ?? (typeof metadata.email === 'string' ? metadata.email : '');
  const fullName =
    (typeof metadata.full_name === 'string' && metadata.full_name) ||
    (typeof metadata.name === 'string' && metadata.name) ||
    email ||
    'Dairy Farmer';
  const avatarUrl =
    (typeof metadata.avatar_url === 'string' && metadata.avatar_url) ||
    (typeof metadata.picture === 'string' && metadata.picture) ||
    undefined;
  const provider =
    typeof user.app_metadata?.provider === 'string'
      ? user.app_metadata.provider
      : 'google';

  return {
    id: user.id,
    email,
    fullName,
    avatarUrl,
    provider,
  };
}

export function extractParamsFromRedirectUrl(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const queryIndex = url.indexOf('?');
  const hashIndex = url.indexOf('#');

  const parseSegment = (segment: string) => {
    const search = new URLSearchParams(segment);
    search.forEach((value, key) => {
      params[key] = value;
    });
  };

  if (queryIndex !== -1) {
    const end = hashIndex > queryIndex ? hashIndex : url.length;
    parseSegment(url.slice(queryIndex + 1, end));
  }
  if (hashIndex !== -1) {
    parseSegment(url.slice(hashIndex + 1));
  }

  return params;
}

export function hasOAuthCallbackParams(url: string | null | undefined): boolean {
  if (!url) {
    return false;
  }
  const params = extractParamsFromRedirectUrl(url);
  return Boolean(
    params.code ||
      (params.access_token && params.refresh_token) ||
      params.error
  );
}

function getCallbackDedupeKey(params: Record<string, string>): string | null {
  if (params.code) {
    return `code:${params.code}`;
  }
  if (params.access_token) {
    return `token:${params.access_token}`;
  }
  if (params.error) {
    return `error:${params.error}:${params.error_description ?? ''}`;
  }
  return null;
}

function pruneExpiredCache(): void {
  const now = Date.now();
  for (const [key, entry] of completedCallbackExchanges.entries()) {
    if (now - entry.timestamp > COMPLETED_CACHE_TTL_MS) {
      completedCallbackExchanges.delete(key);
    }
  }
}

function isCancellationError(errorCode: string, description?: string): boolean {
  const codeLower = errorCode.toLowerCase();
  const descLower = (description ?? '').toLowerCase();
  return (
    codeLower === 'access_denied' ||
    descLower.includes('access_denied') ||
    descLower.includes('cancelled') ||
    descLower.includes('canceled')
  );
}

async function performSessionCompletion(
  params: Record<string, string>
): Promise<CallbackCompletionResult> {
  if (!supabase) {
    return {
      session: null,
      cancelled: false,
      error: getSupabaseConfigStatus().missingReason ?? 'Supabase is not configured.',
    };
  }

  if (params.error) {
    if (isCancellationError(params.error, params.error_description)) {
      return {
        session: null,
        cancelled: true,
        error: null,
      };
    }
    return {
      session: null,
      cancelled: false,
      error: params.error_description || params.error,
    };
  }

  if (params.code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(params.code);
    if (error) {
      return { session: null, cancelled: false, error: error.message };
    }
    return { session: data.session, cancelled: false, error: null };
  }

  if (params.access_token && params.refresh_token) {
    const { data, error } = await supabase.auth.setSession({
      access_token: params.access_token,
      refresh_token: params.refresh_token,
    });
    if (error) {
      return { session: null, cancelled: false, error: error.message };
    }
    return { session: data.session, cancelled: false, error: null };
  }

  return {
    session: null,
    cancelled: false,
    error: 'Authentication callback did not include a valid session or authorization code.',
  };
}

export function hasPendingCallbackExchange(): boolean {
  return inFlightCallbackExchanges.size > 0;
}

/**
 * Completes a Supabase OAuth session from extracted callback parameters.
 * Deduplicates concurrent or repeated exchanges for the same auth code/token.
 */
export async function completeSupabaseSessionFromParams(
  params: Record<string, string>
): Promise<CallbackCompletionResult> {
  pruneExpiredCache();

  const dedupeKey = getCallbackDedupeKey(params);
  if (dedupeKey) {
    const cached = completedCallbackExchanges.get(dedupeKey);
    if (cached) {
      return cached.result;
    }

    const existingPromise = inFlightCallbackExchanges.get(dedupeKey);
    if (existingPromise) {
      return existingPromise;
    }
  }

  const exchangePromise = performSessionCompletion(params)
    .then((result) => {
      if (dedupeKey && (result.session || result.cancelled)) {
        completedCallbackExchanges.set(dedupeKey, {
          result,
          timestamp: Date.now(),
        });
      }
      return result;
    })
    .finally(() => {
      if (dedupeKey) {
        inFlightCallbackExchanges.delete(dedupeKey);
      }
    });

  if (dedupeKey) {
    inFlightCallbackExchanges.set(dedupeKey, exchangePromise);
  }

  return exchangePromise;
}

export async function completeSupabaseSessionFromUrl(
  redirectUrl: string
): Promise<CallbackCompletionResult> {
  const params = extractParamsFromRedirectUrl(redirectUrl);
  return completeSupabaseSessionFromParams(params);
}

export async function signInWithGoogleSupabase(): Promise<{
  result: AuthActionResult;
  session: Session | null;
}> {
  const config = getSupabaseConfigStatus();
  if (!config.isConfigured || !supabase) {
    return {
      result: {
        status: 'error',
        message: config.missingReason ?? 'Supabase configuration is missing.',
      },
      session: null,
    };
  }

  try {
    const redirectTo = getSupabaseRedirectUri();

    if (Platform.OS === 'web') {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });

      if (error || !data?.url) {
        return {
          result: {
            status: 'error',
            message: error?.message ?? 'Could not start Google sign-in with Supabase.',
          },
          session: null,
        };
      }

      if (typeof window !== 'undefined' && data.url) {
        window.location.assign(data.url);
      }

      return {
        result: {
          status: 'redirecting',
          message: 'Redirecting to Google Sign-In...',
        },
        session: null,
      };
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    });

    if (error || !data?.url) {
      return {
        result: {
          status: 'error',
          message: error?.message ?? 'Could not start Google sign-in with Supabase.',
        },
        session: null,
      };
    }

    let browserResult: WebBrowser.WebBrowserAuthSessionResult;
    try {
      browserResult = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    } catch (browserError) {
      // Some Android OEM devices fail to launch Chrome Custom Tabs; fall back to
      // opening the system browser so mydairyapp://auth/callback completes auth.
      try {
        await Linking.openURL(data.url);
        return {
          result: {
            status: 'redirecting',
            message: 'Redirecting to Google Sign-In...',
          },
          session: null,
        };
      } catch {
        return {
          result: {
            status: 'error',
            message:
              browserError instanceof Error
                ? browserError.message
                : 'Unable to open browser for Google Sign-In.',
          },
          session: null,
        };
      }
    }

    if (browserResult.type === 'cancel' || browserResult.type === 'dismiss') {
      if (inFlightCallbackExchanges.size > 0) {
        return {
          result: {
            status: 'redirecting',
            message: 'Completing Google Sign-In...',
          },
          session: null,
        };
      }

      const { data: existingSessionData } = await supabase.auth.getSession();
      if (existingSessionData.session) {
        const mappedExisting = mapSupabaseUser(existingSessionData.session.user);
        return {
          result: {
            status: 'success',
            message: mappedExisting?.email
              ? `Signed in as ${mappedExisting.email}`
              : 'Signed in with Google.',
          },
          session: existingSessionData.session,
        };
      }

      return {
        result: {
          status: 'cancelled',
          message: 'Google Sign-In was cancelled.',
        },
        session: null,
      };
    }

    if (browserResult.type !== 'success' || !browserResult.url) {
      return {
        result: {
          status: 'error',
          message: 'Google Sign-In did not return to the app.',
        },
        session: null,
      };
    }

    const completed = await completeSupabaseSessionFromUrl(browserResult.url);
    if (completed.cancelled) {
      return {
        result: {
          status: 'cancelled',
          message: 'Google Sign-In was cancelled.',
        },
        session: null,
      };
    }

    if (completed.error || !completed.session) {
      return {
        result: {
          status: 'error',
          message: completed.error ?? 'Unable to establish Supabase session.',
        },
        session: null,
      };
    }

    const mapped = mapSupabaseUser(completed.session.user);
    return {
      result: {
        status: 'success',
        message: mapped?.email
          ? `Signed in as ${mapped.email}`
          : 'Signed in with Google.',
      },
      session: completed.session,
    };
  } catch (err) {
    return {
      result: {
        status: 'error',
        message:
          err instanceof Error ? err.message : 'Unable to complete Google Sign-In.',
      },
      session: null,
    };
  }
}

export async function signOutSupabase(): Promise<{ error: string | null }> {
  completedCallbackExchanges.clear();
  if (!supabase) {
    return { error: null };
  }

  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      // Offline or revoked server session: still clear local SecureStore session safely.
      await supabase.auth.signOut({ scope: 'local' });
    }
    return { error: null };
  } catch {
    try {
      await supabase.auth.signOut({ scope: 'local' });
      return { error: null };
    } catch (localErr) {
      return {
        error:
          localErr instanceof Error ? localErr.message : 'Unable to clear local session.',
      };
    }
  }
}
