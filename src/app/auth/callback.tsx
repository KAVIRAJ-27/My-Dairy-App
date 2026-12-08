import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';

import { LoadingState } from '@/components/StateView';
import { ScreenContainer } from '@/components/ScreenContainer';
import { useAuth } from '@/context/AuthContext';

export default function AuthCallbackRoute() {
  const router = useRouter();
  const { isRestoring, isSignedIn } = useAuth();

  useEffect(() => {
    if (isRestoring) {
      return;
    }
    const timer = setTimeout(() => {
      router.replace(isSignedIn ? '/(tabs)' : '/');
    }, 150);
    return () => clearTimeout(timer);
  }, [isRestoring, isSignedIn, router]);

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <LoadingState message="Completing Google sign-in..." />
    </ScreenContainer>
  );
}
