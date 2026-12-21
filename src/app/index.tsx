import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Palette } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import WelcomeScreen from '@/screens/WelcomeScreen';

export default function EntryScreen() {
  const { isLanguageLoaded, hasSelectedLanguage } = useLanguage();

  // Hold a clean branded loading surface until stored language preference resolves,
  // preventing any default-language or login screen flicker on startup.
  if (!isLanguageLoaded) {
    return (
      <View style={styles.loadingGate}>
        <ActivityIndicator size="large" color={Palette.primary} />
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
    backgroundColor: Palette.primaryTint,
  },
});
