import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { WebMobileShell } from '@/components/WebMobileShell';
import { AuthProvider } from '@/context/AuthContext';
import { DairyProvider } from '@/context/DairyContext';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';

void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { isLanguageLoaded } = useLanguage();
  const { isThemeLoaded, palette } = useTheme();

  useEffect(() => {
    if (isLanguageLoaded && isThemeLoaded) {
      void SplashScreen.hideAsync();
    }
  }, [isLanguageLoaded, isThemeLoaded]);

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background } }}>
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
      <ThemeProvider>
        <LanguageProvider>
          <DairyProvider>
            <AuthProvider>
              <WebMobileShell>
                <RootNavigator />
              </WebMobileShell>
            </AuthProvider>
          </DairyProvider>
        </LanguageProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
