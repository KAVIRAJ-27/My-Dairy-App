import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { WebMobileShell } from '@/components/WebMobileShell';
import { Palette } from '@/constants/theme';
import { AuthProvider } from '@/context/AuthContext';
import { DairyProvider } from '@/context/DairyContext';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';

void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { isLanguageLoaded } = useLanguage();

  useEffect(() => {
    if (isLanguageLoaded) {
      void SplashScreen.hideAsync();
    }
  }, [isLanguageLoaded]);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: Palette.background },
        }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="language-select" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="scan-bill" />
        <Stack.Screen name="review-bill" />
        <Stack.Screen name="export-records" />
        <Stack.Screen name="auth/callback" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <DairyProvider>
          <AuthProvider>
            <WebMobileShell>
              <RootNavigator />
            </WebMobileShell>
          </AuthProvider>
        </DairyProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
