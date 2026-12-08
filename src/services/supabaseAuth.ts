import type { Session, User } from '@supabase/supabase-js';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';

import { getSupabaseConfigStatus, supabase } from '@/services/supabase';
import type { AuthActionResult, SupabaseFarmerUser } from '@/types/auth';

WebBrowser.maybeCompleteAuthSession();

export function getSupabaseRedirectUri(): string {
  return AuthSession.makeRedirectUri({
    scheme: 'mydairyapp',
    path: 'auth/callback',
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

function extractParamsFromRedirectUrl(url: string): Record<string, string> {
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

export async function completeSupabaseSessionFromUrl(
  redirectUrl: string
): Promise<{ session: Session | null; error: string | null }> {
  if (!supabase) {
    return {
      session: null,
      error: getSupabaseConfigStatus().missingReason ?? 'Supabase is not configured.',
    };
  }

  const params = extractParamsFromRedirectUrl(redirectUrl);

  if (params.error) {
    return {
      session: null,
      error: params.error_description || params.error,
    };
  }

  if (params.code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(params.code);
    if (error) {
      return { session: null, error: error.message };
    }
    return { session: data.session, error: null };
  }

  if (params.access_token && params.refresh_token) {
    const { data, error } = await supabase.auth.setSession({
      access_token: params.access_token,
      refresh_token: params.refresh_token,
    });
    if (error) {
      return { session: null, error: error.message };
    }
    return { session: data.session, error: null };
  }

  return {
    session: null,
    error: 'Authentication callback did not include a valid session or authorization code.',
  };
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

    const browserResult = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

    if (browserResult.type === 'cancel' || browserResult.type === 'dismiss') {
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
  if (!supabase) {
    return { error: null };
  }

  const { error } = await supabase.auth.signOut();
  if (error) {
    return { error: error.message };
  }
  return { error: null };
}
