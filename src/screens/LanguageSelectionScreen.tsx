import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Redirect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  CardShadow,
  MaxContentWidth,
  Palette,
  Radii,
  Spacing,
  TouchTargets,
} from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { getTranslations, type AppLanguage } from '@/i18n';

const DROP_LOGO_IMAGE = require('../../assets/images/dairy-drop-logo.jpg');

export default function LanguageSelectionScreen() {
  const router = useRouter();
  const {
    supportedLanguages,
    isLanguageLoaded,
    hasSelectedLanguage,
    t,
    setLanguage,
  } = useLanguage();
  const { palette, isDark } = useTheme();

  const [selectedLanguage, setSelectedLanguage] = useState<AppLanguage | null>(null);
  const [saving, setSaving] = useState(false);

  const previewT = useMemo(
    () => (selectedLanguage ? getTranslations(selectedLanguage) : t),
    [selectedLanguage, t]
  );

  if (!isLanguageLoaded) {
    return (
      <View style={[styles.bootContainer, { backgroundColor: palette.primaryTint }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  if (hasSelectedLanguage) {
    return <Redirect href="/" />;
  }

  const handleContinue = async () => {
    if (!selectedLanguage || saving) {
      return;
    }
    setSaving(true);
    try {
      await setLanguage(selectedLanguage);
      router.replace('/');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          <View style={styles.innerContainer}>
            {/* Brand Header */}
            <View style={styles.headerBlock}>
              <View
                style={[
                  styles.logoShell,
                  { borderColor: palette.primaryTintBorder },
                  CardShadow,
                ]}>
                <Image
                  source={DROP_LOGO_IMAGE}
                  style={styles.logoImage}
                  contentFit="cover"
                />
              </View>
              <Text style={[styles.appName, { color: palette.primaryDark }]}>
                {previewT.welcome.appName}
              </Text>
              <Text style={[styles.trilingualHint, { color: palette.textSecondary }]}>
                English · தமிழ் · हिन्दी
              </Text>
            </View>

            {/* Language Selector Card */}
            <View
              style={[
                styles.selectorCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
                CardShadow,
              ]}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconCircle, { backgroundColor: palette.primaryTint }]}>
                  <MaterialCommunityIcons
                    name="translate"
                    size={22}
                    color={palette.primary}
                  />
                </View>
                <Text style={[styles.title, { color: palette.textPrimary }]}>
                  {previewT.languageOnboarding.title}
                </Text>
                <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
                  {previewT.languageOnboarding.subtitle}
                </Text>
              </View>

              <View style={styles.optionsList}>
                {supportedLanguages.map((option) => {
                  const isSelected = selectedLanguage === option.code;
                  return (
                    <Pressable
                      key={option.code}
                      onPress={() => setSelectedLanguage(option.code)}
                      disabled={saving}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={option.nativeLabel}
                      style={({ pressed }) => [
                        styles.optionCard,
                        {
                          borderColor: isSelected ? palette.primary : palette.border,
                          backgroundColor: isSelected ? palette.primaryTint : palette.surface,
                        },
                        pressed && styles.pressed,
                      ]}>
                      <View style={styles.optionTextWrap}>
                        <Text
                          style={[
                            styles.nativeLabel,
                            {
                              color: isSelected
                                ? palette.primaryDark
                                : palette.textPrimary,
                            },
                          ]}>
                          {option.nativeLabel}
                        </Text>
                        {option.englishName !== option.nativeLabel ? (
                          <Text
                            style={[styles.secondaryLabel, { color: palette.textSecondary }]}>
                            {option.englishName}
                          </Text>
                        ) : null}
                      </View>
                      <View
                        style={[
                          styles.radioOuter,
                          {
                            backgroundColor: palette.surface,
                            borderColor: isSelected
                              ? palette.primary
                              : palette.borderStrong,
                          },
                        ]}>
                        {isSelected ? (
                          <View
                            style={[
                              styles.radioInner,
                              { backgroundColor: palette.primary },
                            ]}
                          />
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Primary Continue Action */}
            <View style={styles.footerBlock}>
              {!selectedLanguage ? (
                <Text style={[styles.promptHint, { color: palette.textSecondary }]}>
                  {previewT.languageOnboarding.selectPrompt}
                </Text>
              ) : null}
              <Pressable
                onPress={() => void handleContinue()}
                disabled={!selectedLanguage || saving}
                accessibilityRole="button"
                accessibilityState={{ disabled: !selectedLanguage || saving }}
                accessibilityLabel={previewT.languageOnboarding.continueBtn}
                style={({ pressed }) => [
                  styles.continueButton,
                  { backgroundColor: palette.primary },
                  CardShadow,
                  (!selectedLanguage || saving) && styles.continueButtonDisabled,
                  pressed && selectedLanguage && !saving && styles.pressed,
                ]}>
                {saving ? (
                  <ActivityIndicator size="small" color={Palette.white} />
                ) : null}
                <Text style={styles.continueButtonText}>
                  {saving
                    ? previewT.languageOnboarding.savingBtn
                    : previewT.languageOnboarding.continueBtn}
                </Text>
                {!saving ? (
                  <MaterialCommunityIcons
                    name="arrow-right"
                    size={20}
                    color={Palette.white}
                  />
                ) : null}
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  bootContainer: {
    flex: 1,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  root: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerContainer: {
    width: '100%',
    maxWidth: MaxContentWidth,
    gap: Spacing.xl,
    justifyContent: 'space-between',
  },
  headerBlock: {
    alignItems: 'center',
    gap: Spacing.xs,
  },
  logoShell: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: Palette.white,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Palette.primaryTintBorder,
    marginBottom: Spacing.xs,
  },
  logoImage: {
    width: 80,
    height: 80,
  },
  appName: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    color: Palette.primaryDark,
    letterSpacing: -0.3,
  },
  trilingualHint: {
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  selectorCard: {
    backgroundColor: Palette.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  cardHeader: {
    alignItems: 'center',
    gap: Spacing.xs,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '800',
    color: Palette.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: Palette.textSecondary,
    textAlign: 'center',
  },
  optionsList: {
    gap: Spacing.sm,
  },
  optionCard: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 12,
    borderRadius: Radii.lg,
    borderWidth: 1.5,
    borderColor: Palette.border,
    backgroundColor: Palette.surface,
    gap: Spacing.md,
  },
  optionCardSelected: {
    borderColor: Palette.primary,
    backgroundColor: Palette.primaryTint,
  },
  optionTextWrap: {
    flex: 1,
    gap: 2,
  },
  nativeLabel: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  nativeLabelSelected: {
    color: Palette.primaryDark,
  },
  secondaryLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: Palette.textSecondary,
  },
  radioOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: Palette.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.white,
  },
  radioOuterSelected: {
    borderColor: Palette.primary,
  },
  radioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Palette.primary,
  },
  footerBlock: {
    gap: Spacing.sm,
    alignItems: 'center',
  },
  promptHint: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textSecondary,
    textAlign: 'center',
  },
  continueButton: {
    width: '100%',
    minHeight: Math.max(TouchTargets.buttonHeight, 54),
    backgroundColor: Palette.primary,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  continueButtonDisabled: {
    opacity: 0.48,
  },
  continueButtonText: {
    fontSize: 16.5,
    fontWeight: '700',
    color: Palette.white,
  },
  pressed: {
    opacity: 0.88,
  },
});
