import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';

interface DemoBannerProps {
  title?: string;
  message: string;
  tone?: 'info' | 'warning';
}

export function DemoBanner({
  title,
  message,
  tone = 'info',
}: DemoBannerProps) {
  const { t } = useLanguage();
  const { palette } = useTheme();
  const isWarning = tone === 'warning';
  const resolvedTitle = title ?? t.review.cloudSyncNoticeTitle;

  return (
    <View
      style={[
        styles.banner,
        isWarning
          ? {
              backgroundColor: palette.warningTint,
              borderColor: palette.warningBorder,
            }
          : {
              backgroundColor: palette.primaryTint,
              borderColor: palette.primaryTintBorder,
            },
      ]}>
      <MaterialCommunityIcons
        name={isWarning ? 'information-outline' : 'flask-outline'}
        size={20}
        color={isWarning ? palette.warning : palette.primary}
        style={styles.icon}
      />
      <View style={styles.textWrap}>
        <Text
          style={[
            styles.title,
            { color: isWarning ? palette.warning : palette.primaryDark },
          ]}>
          {resolvedTitle}
        </Text>
        <Text style={[styles.message, { color: palette.textSecondary }]}>
          {message}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  infoBanner: {
    backgroundColor: Palette.primaryTint,
    borderColor: Palette.primaryTintBorder,
  },
  warningBanner: {
    backgroundColor: Palette.warningTint,
    borderColor: Palette.warningBorder,
  },
  icon: {
    marginTop: 2,
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...Typography.label,
    fontWeight: '700',
  },
  message: {
    ...Typography.caption,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
});
