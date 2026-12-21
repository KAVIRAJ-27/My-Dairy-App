import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Palette, Radii, Spacing, TouchTargets, Typography } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBackPress?: () => void;
  rightElement?: React.ReactNode;
  variant?: 'blue' | 'white';
}

export function AppHeader({
  title,
  subtitle,
  showBack = false,
  onBackPress,
  rightElement,
  variant = 'blue',
}: AppHeaderProps) {
  const router = useRouter();
  const { t } = useLanguage();
  const { palette } = useTheme();
  const isBlue = variant === 'blue';

  const handleBack = () => {
    if (onBackPress) {
      onBackPress();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  return (
    <View
      style={[
        styles.container,
        isBlue
          ? { backgroundColor: palette.headerBg }
          : {
              backgroundColor: palette.surface,
              borderBottomWidth: 1,
              borderBottomColor: palette.border,
            },
      ]}>
      <View style={styles.leftRow}>
        {showBack ? (
          <Pressable
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel={t.common.goBack}
            style={({ pressed }) => [
              styles.backButton,
              isBlue
                ? styles.backButtonBlue
                : { backgroundColor: palette.primaryTint },
              pressed && styles.pressed,
            ]}>
            <MaterialCommunityIcons
              name="arrow-left"
              size={22}
              color={isBlue ? palette.white : palette.primary}
            />
          </Pressable>
        ) : null}

        <View style={styles.titleBlock}>
          <Text
            numberOfLines={1}
            style={[
              styles.title,
              { color: isBlue ? palette.white : palette.textPrimary },
            ]}>
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={1}
              style={[
                styles.subtitle,
                {
                  color: isBlue
                    ? 'rgba(255, 255, 255, 0.85)'
                    : palette.textSecondary,
                },
              ]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      {rightElement ? <View style={styles.rightSlot}>{rightElement}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    minHeight: 64,
    gap: Spacing.md,
  },
  blueContainer: {
    backgroundColor: Palette.primary,
  },
  whiteContainer: {
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  backButton: {
    width: TouchTargets.minHeight,
    height: TouchTargets.minHeight,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonBlue: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  backButtonWhite: {
    backgroundColor: Palette.primaryTint,
  },
  titleBlock: {
    flex: 1,
  },
  title: {
    ...Typography.title,
    fontSize: 20,
    lineHeight: 26,
  },
  titleLight: {
    color: Palette.white,
  },
  titleDark: {
    color: Palette.textPrimary,
  },
  subtitle: {
    ...Typography.caption,
    marginTop: 2,
  },
  subtitleLight: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
  subtitleDark: {
    color: Palette.textSecondary,
  },
  rightSlot: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.75,
  },
});
