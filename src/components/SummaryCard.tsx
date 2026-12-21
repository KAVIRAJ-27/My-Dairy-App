import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import type { MaterialIconName } from '@/components/AppButton';
import { useTheme } from '@/context/ThemeContext';

interface SummaryCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: MaterialIconName;
  tone?: 'blue' | 'green' | 'neutral';
  style?: StyleProp<ViewStyle>;
}

export function SummaryCard({
  title,
  value,
  subtitle,
  icon,
  tone = 'blue',
  style,
}: SummaryCardProps) {
  const { palette } = useTheme();
  const iconBg =
    tone === 'green'
      ? palette.successTint
      : tone === 'blue'
        ? palette.primaryTint
        : palette.surfaceMuted;

  const iconColor =
    tone === 'green'
      ? palette.success
      : tone === 'blue'
        ? palette.primary
        : palette.textSecondary;

  const valueColor =
    tone === 'green' ? palette.success : palette.textPrimary;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
        CardShadow,
        style,
      ]}>
      <View style={styles.topRow}>
        <View style={[styles.iconBadge, { backgroundColor: iconBg }]}>
          <MaterialCommunityIcons name={icon} size={20} color={iconColor} />
        </View>
        <Text
          style={[styles.title, { color: palette.textSecondary }]}
          numberOfLines={2}>
          {title}
        </Text>
      </View>

      <Text
        style={[styles.value, { color: valueColor }]}
        numberOfLines={1}
        adjustsFontSizeToFit>
        {value}
      </Text>

      {subtitle ? (
        <Text
          style={[styles.subtitle, { color: palette.textMuted }]}
          numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Typography.label,
    color: Palette.textSecondary,
    flex: 1,
  },
  value: {
    ...Typography.heroNumber,
    fontSize: 24,
    lineHeight: 30,
    marginTop: 2,
  },
  subtitle: {
    ...Typography.caption,
    color: Palette.textMuted,
  },
});
