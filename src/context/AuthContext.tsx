import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { useDairy } from '@/context/DairyContext';
import {
  getSupabaseConfigStatus,
  registerSupabaseAppStateRefresh,
  supabase,
  type SupabaseConfigStatus,
} from '@/services/supabase';
import {
  completeSupabaseSessionFromUrl,
  getSupabaseRedirectUri,
  mapSupabaseUser,
  signInWithGoogleSupabase,
  signOutSupabase,
} from '@/services/supabaseAuth';
import type {
  AuthActionResult,
  AuthOperationStatus,
  SupabaseFarmerUser,
} from '@/types/auth';

interface AuthContextValue {
  isRestoring: boolean;
  supabaseConfig: SupabaseConfigStatus;
  redirectUri: string;
  isSignedIn: boolean;
  user: SupabaseFarmerUser | null;
  authStatus: AuthOperationStatus;
  statusMessage: string | null;
  errorMessage: string | null;
  signInWithGoogle: () => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  clearFeedback: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { syncSupabaseAccountMetadata } = useDairy();

  const [session, setSession] = useState<Session | null>(null);
  const [isRestoring, setIsRestoring] = useState<boolean>(supabase !== null);
  const [authStatus, setAuthStatus] = useState<AuthOperationStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const supabaseConfig = useMemo(() => getSupabaseConfigStatus(), []);
  const redirectUri = useMemo(() => getSupabaseRedirectUri(), []);

  const syncUserToLocalDb = useCallback(
    async (activeSession: Session | null) => {
      const mapped = mapSupabaseUser(activeSession?.user ?? null);
      await syncSupabaseAccountMetadata(
        mapped?.id ?? null,
        mapped?.email || null
      );
    },
    [syncSupabaseAccountMetadata]
  );

  useEffect(() => {
    registerSupabaseAppStateRefresh();

    if (!supabase) {
      return;
    }

    const client = supabase;
    let cancelled = false;

    async function restoreSession() {
      try {
        const { data, error } = await client.auth.getSession();
        if (cancelled) return;

        if (error) {
          setErrorMessage(error.message);
          setSession(null);
          await syncUserToLocalDb(null);
          return;
        }

        setSession(data.session);
        await syncUserToLocalDb(data.session);
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to restore cloud session.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsRestoring(false);
        }
      }
    }

    void restoreSession();

    const { data: authListener } = client.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (cancelled) return;
        setSession(nextSession);
        void syncUserToLocalDb(nextSession);
      }
    );

    const handleDeepLink = async (url: string | null) => {
      if (!url || (!url.includes('code=') && !url.includes('access_token='))) {
        return;
      }
      const completed = await completeSupabaseSessionFromUrl(url);
      if (cancelled) return;
      if (completed.error) {
        setAuthStatus('error');
        setErrorMessage(completed.error);
      } else if (completed.session) {
        setSession(completed.session);
        setAuthStatus('success');
        setErrorMessage(null);
        await syncUserToLocalDb(completed.session);
      }
    };

    void Linking.getInitialURL().then((initialUrl) => {
      void handleDeepLink(initialUrl);
    });

    const linkSub = Linking.addEventListener('url', (event) => {
      void handleDeepLink(event.url);
    });

    return () => {
      cancelled = true;
      authListener.subscription.unsubscribe();
      linkSub.remove();
    };
  }, [syncUserToLocalDb]);

  const signInWithGoogle = useCallback(async (): Promise<AuthActionResult> => {
    setAuthStatus('loading');
    setErrorMessage(null);
    setStatusMessage(null);

    const { result, session: newSession } = await signInWithGoogleSupabase();

    if (result.status === 'success' && newSession) {
      setSession(newSession);
      setAuthStatus('success');
      setStatusMessage(result.message ?? 'Signed in with Google.');
      await syncUserToLocalDb(newSession);
      return result;
    }

    if (result.status === 'cancelled') {
      setAuthStatus('cancelled');
      setStatusMessage(result.message ?? 'Google Sign-In was cancelled.');
      return result;
    }

    setAuthStatus('error');
    setErrorMessage(result.message ?? 'Google Sign-In failed.');
    return result;
  }, [syncUserToLocalDb]);

  const signOut = useCallback(async (): Promise<void> => {
    setAuthStatus('loading');
    setErrorMessage(null);
    setStatusMessage(null);

    const { error } = await signOutSupabase();
    if (error) {
      setAuthStatus('error');
      setErrorMessage(error);
      return;
    }

    setSession(null);
    setAuthStatus('idle');
    setStatusMessage('Signed out from Supabase account.');
    await syncUserToLocalDb(null);
  }, [syncUserToLocalDb]);

  const clearFeedback = useCallback(() => {
    setStatusMessage(null);
    setErrorMessage(null);
    setAuthStatus('idle');
  }, []);

  const user = useMemo(
    () => mapSupabaseUser(session?.user ?? null),
    [session?.user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isRestoring,
      supabaseConfig,
      redirectUri,
      isSignedIn: session !== null && user !== null,
      user,
      authStatus,
      statusMessage,
      errorMessage,
      signInWithGoogle,
      signOut,
      clearFeedback,
    }),
    [
      isRestoring,
      supabaseConfig,
      redirectUri,
      session,
      user,
      authStatus,
      statusMessage,
      errorMessage,
      signInWithGoogle,
      signOut,
      clearFeedback,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
