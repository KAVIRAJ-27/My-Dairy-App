import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import type { MaterialIconName } from '@/components/AppButton';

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
  const iconBg =
    tone === 'green'
      ? Palette.successTint
      : tone === 'blue'
        ? Palette.primaryTint
        : Palette.surfaceMuted;

  const iconColor =
    tone === 'green'
      ? Palette.success
      : tone === 'blue'
        ? Palette.primary
        : Palette.textSecondary;

  const valueColor =
    tone === 'green' ? Palette.success : Palette.textPrimary;

  return (
    <View style={[styles.card, CardShadow, style]}>
      <View style={styles.topRow}>
        <View style={[styles.iconBadge, { backgroundColor: iconBg }]}>
          <MaterialCommunityIcons name={icon} size={20} color={iconColor} />
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
      </View>

      <Text style={[styles.value, { color: valueColor }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>

      {subtitle ? (
        <Text style={styles.subtitle} numberOfLines={1}>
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
