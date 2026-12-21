import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  CardShadow,
  Palette,
  Spacing,
  TouchTargets,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

export type AppButtonVariant =
  | 'primary'
  | 'secondary'
  | 'success'
  | 'outline'
  | 'danger'
  | 'white';

export type MaterialIconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: AppButtonVariant;
  icon?: MaterialIconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
  testID,
}: AppButtonProps) {
  const { palette } = useTheme();
  const isDisabled = disabled || loading;

  const containerStyle = [
    styles.base,
    variant === 'primary' && { backgroundColor: palette.primary },
    variant === 'secondary' && {
      backgroundColor: palette.primaryTint,
      borderWidth: 1,
      borderColor: palette.primaryTintBorder,
    },
    variant === 'success' && { backgroundColor: palette.success },
    variant === 'outline' && {
      backgroundColor: palette.surface,
      borderWidth: 1.5,
      borderColor: palette.primary,
    },
    variant === 'danger' && { backgroundColor: palette.danger },
    variant === 'white' && [
      {
        backgroundColor: palette.surface,
        borderWidth: 1,
        borderColor: palette.border,
      },
      CardShadow,
    ],
    isDisabled && styles.disabled,
    style,
  ];

  const textColor =
    variant === 'outline'
      ? palette.primary
      : variant === 'secondary'
        ? palette.primaryDark
        : variant === 'white'
          ? palette.textPrimary
          : palette.white;

  const iconColor = variant === 'white' ? palette.primary : textColor;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [containerStyle, pressed && !isDisabled && styles.pressed]}>
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : icon ? (
        <MaterialCommunityIcons name={icon} size={20} color={iconColor} />
      ) : null}
      <Text
        style={[styles.label, { color: textColor }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: TouchTargets.buttonHeight,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  primary: {
    backgroundColor: Palette.primary,
  },
  secondary: {
    backgroundColor: Palette.primaryTint,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
  },
  success: {
    backgroundColor: Palette.success,
  },
  outline: {
    backgroundColor: Palette.white,
    borderWidth: 1.5,
    borderColor: Palette.primary,
  },
  danger: {
    backgroundColor: Palette.danger,
  },
  whiteBtn: {
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.86,
  },
  label: {
    ...Typography.cardTitle,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
});
