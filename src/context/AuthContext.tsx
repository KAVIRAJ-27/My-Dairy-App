import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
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
  hasPendingCallbackExchange,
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
  const { t, format } = useLanguage();
  const authStringsRef = useRef(t.auth);
  useEffect(() => {
    authStringsRef.current = t.auth;
  }, [t.auth]);

  const [session, setSession] = useState<Session | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const isProcessingCallbackRef = useRef<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(supabase !== null);
  const [isProcessingCallback, setIsProcessingCallback] = useState<boolean>(false);

  const updateSessionState = useCallback((nextSession: Session | null) => {
    sessionRef.current = nextSession;
    setSession(nextSession);
  }, []);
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
        setStatusMessage(t.auth.cancelled);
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
        updateSessionState(completed.session);
        setAuthStatus('success');
        setErrorMessage(null);
        setStatusMessage(
          mapped?.email
            ? format(t.auth.signedInAsEmail, { email: mapped.email })
            : t.auth.signedInGeneric
        );
        await syncUserToLocalDb(completed.session);
      }
    },
    [syncUserToLocalDb, t.auth.cancelled, t.auth.signedInAsEmail, t.auth.signedInGeneric, format, updateSessionState]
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
          updateSessionState(null);
          await syncUserToLocalDb(null);
          return;
        }

        updateSessionState(data.session);
        await syncUserToLocalDb(data.session);
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : authStringsRef.current.unableRestore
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
        updateSessionState(nextSession);
        void syncUserToLocalDb(nextSession);
      }
    );

    const linkSub = Linking.addEventListener('url', (event) => {
      if (!hasOAuthCallbackParams(event.url)) {
        return;
      }
      isProcessingCallbackRef.current = true;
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
                : authStringsRef.current.unableComplete
            );
          }
        })
        .finally(() => {
          isProcessingCallbackRef.current = false;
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
  }, [applyCallbackCompletion, syncUserToLocalDb, updateSessionState]);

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
      updateSessionState(newSession);
      setAuthStatus('success');
      setStatusMessage(result.message ?? t.auth.signedInGeneric);
      await syncUserToLocalDb(newSession);
      return result;
    }

    if (result.status === 'redirecting') {
      setStatusMessage(result.message ?? t.auth.redirecting);
      return result;
    }

    if (sessionRef.current) {
      const mapped = mapSupabaseUser(sessionRef.current.user);
      const message = mapped?.email
        ? format(t.auth.signedInAsEmail, { email: mapped.email })
        : t.auth.signedInGeneric;
      setAuthStatus('success');
      setStatusMessage(message);
      return { status: 'success', message };
    }

    if (isProcessingCallbackRef.current || hasPendingCallbackExchange()) {
      setStatusMessage(t.auth.completingSignIn);
      return { status: 'redirecting', message: t.auth.completingSignIn };
    }

    if (result.status === 'cancelled') {
      setAuthStatus('cancelled');
      setStatusMessage(result.message ?? t.auth.cancelled);
      return result;
    }

    setAuthStatus('error');
    setErrorMessage(result.message ?? t.auth.failedGeneric);
    return result;
  }, [
    format,
    syncUserToLocalDb,
    t.auth.cancelled,
    t.auth.completingSignIn,
    t.auth.failedGeneric,
    t.auth.redirecting,
    t.auth.signedInAsEmail,
    t.auth.signedInGeneric,
    updateSessionState,
  ]);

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

    updateSessionState(null);
    setAuthStatus('idle');
    setStatusMessage(t.auth.signedOut);
    await syncUserToLocalDb(null);
  }, [syncUserToLocalDb, t.auth.signedOut, updateSessionState]);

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
