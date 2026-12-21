import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AppButton, type MaterialIconName } from '@/components/AppButton';
import { Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';

export function LoadingState({ message }: { message?: string }) {
  const { t } = useLanguage();
  const { palette } = useTheme();
  return (
    <View style={styles.centerBox}>
      <ActivityIndicator size="large" color={palette.primary} />
      <Text style={[styles.loadingText, { color: palette.textSecondary }]}>
        {message ?? t.states.loadingDefault}
      </Text>
    </View>
  );
}

interface EmptyStateProps {
  icon?: MaterialIconName;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export function EmptyState({
  icon = 'cow',
  title,
  message,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
}: EmptyStateProps) {
  const { palette } = useTheme();
  return (
    <View
      style={[
        styles.cardBox,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}>
      <View style={[styles.iconCircle, { backgroundColor: palette.primaryTint }]}>
        <MaterialCommunityIcons name={icon} size={34} color={palette.primary} />
      </View>
      <Text style={[styles.title, { color: palette.textPrimary }]}>{title}</Text>
      <Text style={[styles.message, { color: palette.textSecondary }]}>{message}</Text>
      {actionLabel && onAction ? (
        <View style={styles.actionsWrap}>
          <AppButton label={actionLabel} onPress={onAction} icon="plus-circle-outline" />
          {secondaryLabel && onSecondaryAction ? (
            <AppButton
              label={secondaryLabel}
              onPress={onSecondaryAction}
              variant="secondary"
              icon="restore"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title,
  message,
  onRetry,
}: ErrorStateProps) {
  const { t } = useLanguage();
  const { palette } = useTheme();
  return (
    <View
      style={[
        styles.cardBox,
        { backgroundColor: palette.surface, borderColor: palette.dangerBorder },
      ]}>
      <View style={[styles.iconCircle, { backgroundColor: palette.dangerTint }]}>
        <MaterialCommunityIcons
          name="alert-circle-outline"
          size={34}
          color={palette.danger}
        />
      </View>
      <Text style={[styles.title, { color: palette.textPrimary }]}>
        {title ?? t.states.errorDefaultTitle}
      </Text>
      <Text style={[styles.message, { color: palette.textSecondary }]}>{message}</Text>
      {onRetry ? (
        <View style={styles.actionsWrap}>
          <AppButton label={t.common.tryAgain} onPress={onRetry} icon="refresh" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xxl,
    gap: Spacing.md,
  },
  loadingText: {
    ...Typography.bodyMedium,
    color: Palette.textSecondary,
    textAlign: 'center',
  },
  cardBox: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  errorCard: {
    borderColor: Palette.dangerBorder,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorIconCircle: {
    backgroundColor: Palette.dangerTint,
  },
  title: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
    textAlign: 'center',
  },
  message: {
    ...Typography.body,
    color: Palette.textSecondary,
    textAlign: 'center',
  },
  actionsWrap: {
    width: '100%',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
});
