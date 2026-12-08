import React from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from 'react-native';

import { Palette, Radii, Spacing, TouchTargets, Typography } from '@/constants/theme';

interface FormFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  unit?: string;
  keyboardType?: KeyboardTypeOptions;
  error?: string;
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
  editable = true,
  multiline = false,
}: FormFieldProps) {
  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputRow,
          multiline && styles.multilineRow,
          !editable && styles.readOnlyRow,
          Boolean(error) && styles.errorRow,
        ]}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={Palette.textMuted}
          keyboardType={keyboardType}
          editable={editable}
          multiline={multiline}
          style={[styles.input, multiline && styles.multilineInput]}
        />
        {unit ? (
          <View style={styles.unitBadge}>
            <Text style={styles.unitText}>{unit}</Text>
          </View>
        ) : null}
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  label: {
    ...Typography.label,
    color: Palette.textPrimary,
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
