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
  completeSupabaseSessionFromParams,
  completeSupabaseSessionFromUrl,
  getSupabaseRedirectUri,
  hasOAuthCallbackParams,
  mapSupabaseUser,
  signInWithGoogleSupabase,
  signOutSupabase,
  type CallbackCompletionResult,
} from '@/services/supabaseAuth';
import type {
  AuthActionResult,
  AuthOperationStatus,
  SupabaseFarmerUser,
} from '@/types/auth';

interface AuthContextValue {
  isRestoring: boolean;
  isProcessingCallback: boolean;
  supabaseConfig: SupabaseConfigStatus;
  redirectUri: string;
  isSignedIn: boolean;
  user: SupabaseFarmerUser | null;
  authStatus: AuthOperationStatus;
  statusMessage: string | null;
  errorMessage: string | null;
  signInWithGoogle: () => Promise<AuthActionResult>;
  handleCallbackParams: (params: Record<string, string>) => Promise<void>;
  signOut: () => Promise<void>;
  clearFeedback: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { syncSupabaseAccountMetadata } = useDairy();

  const [session, setSession] = useState<Session | null>(null);
  const [isRestoring, setIsRestoring] = useState<boolean>(supabase !== null);
  const [isProcessingCallback, setIsProcessingCallback] = useState<boolean>(false);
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

  const applyCallbackCompletion = useCallback(
    async (completed: CallbackCompletionResult) => {
      if (completed.cancelled) {
        setAuthStatus('cancelled');
        setErrorMessage(null);
        setStatusMessage('Google Sign-In was cancelled.');
        return;
      }

      if (completed.error) {
        setAuthStatus('error');
        setStatusMessage(null);
        setErrorMessage(completed.error);
        return;
      }

      if (completed.session) {
        const mapped = mapSupabaseUser(completed.session.user);
        setSession(completed.session);
        setAuthStatus('success');
        setErrorMessage(null);
        setStatusMessage(
          mapped?.email
            ? `Signed in as ${mapped.email}`
            : 'Signed in with Google.'
        );
        await syncUserToLocalDb(completed.session);
      }
    },
    [syncUserToLocalDb]
  );

  useEffect(() => {
    registerSupabaseAppStateRefresh();

    if (!supabase) {
      return;
    }

    const client = supabase;
    let cancelled = false;

    async function bootstrapAuth() {
      try {
        const initialUrl = await Linking.getInitialURL();
        if (cancelled) return;

        if (hasOAuthCallbackParams(initialUrl)) {
          const completed = await completeSupabaseSessionFromUrl(initialUrl!);
          if (cancelled) return;
          await applyCallbackCompletion(completed);
          return;
        }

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

    void bootstrapAuth();

    const { data: authListener } = client.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (cancelled) return;
        setSession(nextSession);
        void syncUserToLocalDb(nextSession);
      }
    );

    const linkSub = Linking.addEventListener('url', (event) => {
      if (!hasOAuthCallbackParams(event.url)) {
        return;
      }
      setIsProcessingCallback(true);
      void completeSupabaseSessionFromUrl(event.url)
        .then(async (completed) => {
          if (!cancelled) {
            await applyCallbackCompletion(completed);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setAuthStatus('error');
            setErrorMessage(
              err instanceof Error
                ? err.message
                : 'Unable to complete Google sign-in.'
            );
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsProcessingCallback(false);
          }
        });
    });

    return () => {
      cancelled = true;
      authListener.subscription.unsubscribe();
      linkSub.remove();
    };
  }, [applyCallbackCompletion, syncUserToLocalDb]);

  const handleCallbackParams = useCallback(
    async (params: Record<string, string>) => {
      const completed = await completeSupabaseSessionFromParams(params);
      await applyCallbackCompletion(completed);
    },
    [applyCallbackCompletion]
  );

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

    if (result.status === 'redirecting') {
      setStatusMessage(result.message ?? 'Redirecting to Google Sign-In...');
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
      isProcessingCallback,
      supabaseConfig,
      redirectUri,
      isSignedIn: session !== null && user !== null,
      user,
      authStatus,
      statusMessage,
      errorMessage,
      signInWithGoogle,
      handleCallbackParams,
      signOut,
      clearFeedback,
    }),
    [
      isRestoring,
      isProcessingCallback,
      supabaseConfig,
      redirectUri,
      session,
      user,
      authStatus,
      statusMessage,
      errorMessage,
      signInWithGoogle,
      handleCallbackParams,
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
