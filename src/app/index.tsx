import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import WelcomeScreen from '@/screens/WelcomeScreen';

export default function EntryScreen() {
  const { isLanguageLoaded, hasSelectedLanguage } = useLanguage();
  const { palette } = useTheme();

  // Hold a clean branded loading surface until stored language preference resolves,
  // preventing any default-language or login screen flicker on startup.
  if (!isLanguageLoaded) {
    return (
      <View style={[styles.loadingGate, { backgroundColor: palette.primaryTint }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  if (!hasSelectedLanguage) {
    return <Redirect href="/language-select" />;
  }

  return <WelcomeScreen />;
}

const styles = StyleSheet.create({
  loadingGate: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
