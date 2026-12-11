import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Palette } from '@/constants/theme';
import { AuthProvider } from '@/context/AuthContext';
import { DairyProvider } from '@/context/DairyContext';
import { LanguageProvider } from '@/context/LanguageContext';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <DairyProvider>
          <AuthProvider>
            <StatusBar style="light" />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Palette.background } }}>
              <Stack.Screen name="index" />
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="scan-bill" />
              <Stack.Screen name="review-bill" />
              <Stack.Screen name="export-records" />
              <Stack.Screen name="auth/callback" />
            </Stack>
          </AuthProvider>
        </DairyProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
