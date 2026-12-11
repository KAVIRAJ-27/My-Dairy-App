import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { ScreenContainer } from '@/components/ScreenContainer';
import { ErrorState, LoadingState } from '@/components/StateView';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';

function pickParam(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return undefined;
}

export default function AuthCallbackRoute() {
  const router = useRouter();
  const rawParams = useLocalSearchParams();
  const { t } = useLanguage();

  const callbackParams = useMemo(() => {
    const out: Record<string, string> = {};
    const keys = [
      'code',
      'access_token',
      'refresh_token',
      'error',
      'error_description',
    ] as const;

    for (const key of keys) {
      const val = pickParam(rawParams[key]);
      if (val) {
        out[key] = val;
      }
    }
    return out;
  }, [rawParams]);

  const hasCallbackParams = Boolean(
    callbackParams.code ||
      (callbackParams.access_token && callbackParams.refresh_token) ||
      callbackParams.error
  );

  const {
    isRestoring,
    isProcessingCallback,
    isSignedIn,
    authStatus,
    errorMessage,
    handleCallbackParams,
    signInWithGoogle,
    clearFeedback,
  } = useAuth();

  const [handlingRouteParams, setHandlingRouteParams] =
    useState<boolean>(hasCallbackParams);
  const handledRef = useRef(false);

  useEffect(() => {
    if (!hasCallbackParams || handledRef.current) {
      return;
    }

    handledRef.current = true;
    let cancelled = false;

    void handleCallbackParams(callbackParams).finally(() => {
      if (!cancelled) {
        setHandlingRouteParams(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [hasCallbackParams, callbackParams, handleCallbackParams]);

  const isWaiting =
    isRestoring ||
    isProcessingCallback ||
    handlingRouteParams ||
    authStatus === 'loading';

  useEffect(() => {
    if (isWaiting) {
      return;
    }

    if (isSignedIn) {
      router.replace('/(tabs)');
      return;
    }

    if (authStatus === 'cancelled' || (authStatus === 'idle' && !errorMessage)) {
      router.replace('/');
    }
  }, [isWaiting, isSignedIn, authStatus, errorMessage, router]);

  if (isWaiting || isSignedIn) {
    return (
      <ScreenContainer edges={['top', 'bottom']}>
        <LoadingState message={t.auth.completingSignIn} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.errorContainer}>
        <ErrorState
          title={t.auth.signInFailedTitle}
          message={errorMessage ?? t.auth.signInFailedDefault}
          onRetry={() => void signInWithGoogle()}
        />
        <AppButton
          label={t.auth.backToWelcome}
          icon="arrow-left"
          variant="outline"
          onPress={() => {
            clearFeedback();
            router.replace('/');
          }}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
    gap: Spacing.md,
  },
});
