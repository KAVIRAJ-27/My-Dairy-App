import React from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from 'react-native';

import { Palette, Radii, Spacing, TouchTargets, Typography } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';

interface FormFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  unit?: string;
  keyboardType?: KeyboardTypeOptions;
  error?: string;
  attentionBadge?: 'missing' | 'uncertain';
  editable?: boolean;
  multiline?: boolean;
}

export function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  unit,
  keyboardType = 'default',
  error,
  attentionBadge,
  editable = true,
  multiline = false,
}: FormFieldProps) {
  const { t } = useLanguage();
  const { palette, isDark } = useTheme();
  const showAttention = !error && Boolean(attentionBadge);

  return (
    <View style={styles.wrapper}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: palette.textPrimary }]}>{label}</Text>
        {attentionBadge === 'missing' ? (
          <View
            style={[
              styles.attentionPill,
              {
                backgroundColor: palette.warningTint,
                borderColor: palette.warningBorder,
              },
            ]}>
            <Text style={[styles.attentionPillText, { color: palette.warning }]}>
              {t.review.enterFromBill}
            </Text>
          </View>
        ) : attentionBadge === 'uncertain' ? (
          <View
            style={[
              styles.attentionPill,
              {
                backgroundColor: palette.warningTint,
                borderColor: palette.warningBorder,
              },
            ]}>
            <Text style={[styles.attentionPillText, { color: palette.warning }]}>
              {t.review.checkOcr}
            </Text>
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: palette.surface,
            borderColor: palette.borderStrong,
          },
          multiline && styles.multilineRow,
          !editable && { backgroundColor: palette.surfaceMuted },
          showAttention && {
            borderColor: palette.warning,
            backgroundColor: isDark ? palette.warningTint : '#FFFDF7',
          },
          Boolean(error) && { borderColor: palette.danger },
        ]}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={palette.textMuted}
          keyboardType={keyboardType}
          editable={editable}
          multiline={multiline}
          style={[
            styles.input,
            { color: palette.textPrimary },
            multiline && styles.multilineInput,
          ]}
        />
        {unit ? (
          <View
            style={[styles.unitBadge, { backgroundColor: palette.primaryTint }]}>
            <Text style={[styles.unitText, { color: palette.primaryDark }]}>
              {unit}
            </Text>
          </View>
        ) : null}
      </View>
      {error ? (
        <Text style={[styles.errorText, { color: palette.danger }]}>{error}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs,
  },
  label: {
    ...Typography.label,
    color: Palette.textPrimary,
    flexShrink: 1,
  },
  attentionPill: {
    backgroundColor: Palette.warningTint,
    borderWidth: 1,
    borderColor: Palette.warningBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  attentionPillText: {
    ...Typography.caption,
    fontSize: 10,
    fontWeight: '700',
    color: Palette.warning,
  },
  inputRow: {
    minHeight: TouchTargets.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surface,
    borderWidth: 1.5,
    borderColor: Palette.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
  },
  multilineRow: {
    minHeight: 84,
    alignItems: 'flex-start',
    paddingVertical: Spacing.sm,
  },
  readOnlyRow: {
    backgroundColor: Palette.surfaceMuted,
  },
  attentionRow: {
    borderColor: Palette.warning,
    backgroundColor: '#FFFDF7',
  },
  errorRow: {
    borderColor: Palette.danger,
  },
  input: {
    flex: 1,
    ...Typography.bodyMedium,
    color: Palette.textPrimary,
    paddingVertical: Spacing.sm,
  },
  multilineInput: {
    textAlignVertical: 'top',
  },
  unitBadge: {
    backgroundColor: Palette.primaryTint,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radii.sm,
  },
  unitText: {
    ...Typography.caption,
    color: Palette.primaryDark,
    fontWeight: '700',
  },
  errorText: {
    ...Typography.caption,
    color: Palette.danger,
  },
});
