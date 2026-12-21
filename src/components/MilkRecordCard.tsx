import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { getLocalizedMilkType } from '@/i18n';
import {
  formatCurrency,
  formatLiters,
  formatPercent,
  formatShortDate,
} from '@/services/analytics';
import type { MilkBillRecord } from '@/types/dairy';

interface MilkRecordCardProps {
  record: MilkBillRecord;
  currencySymbol?: string;
  onPress?: (record: MilkBillRecord) => void;
  compact?: boolean;
}

export function MilkRecordCard({
  record,
  currencySymbol = '₹',
  onPress,
  compact = false,
}: MilkRecordCardProps) {
  const { t, format } = useLanguage();
  const { palette, isDark } = useTheme();
  const isMorning = record.shift === 'Morning';
  const sessionLabel = isMorning ? t.shifts.morningSession : t.shifts.eveningSession;
  const milkTypeLabel = getLocalizedMilkType(record.milkType, t);

  const statusMeta = record.syncStatus === 'synced'
    ? { label: t.common.synced, color: palette.success, bg: palette.successTint, icon: 'cloud-check-outline' as const }
    : record.syncStatus === 'syncing'
      ? { label: t.home.syncingShort, color: palette.primary, bg: palette.primaryTint, icon: 'cloud-sync-outline' as const }
      : record.syncStatus === 'failed'
        ? { label: t.history.syncFailedBadge, color: palette.danger, bg: palette.dangerTint, icon: 'cloud-alert-outline' as const }
        : { label: t.common.pending, color: palette.warning, bg: palette.warningTint, icon: 'cloud-upload-outline' as const };

  return (
    <Pressable
      onPress={onPress ? () => onPress(record) : undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${sessionLabel}, ${record.collectionDate}, ${formatLiters(record.quantityLiters)}, ${formatCurrency(record.totalAmount, currencySymbol)}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
        compact && styles.cardCompact,
        CardShadow,
        pressed && onPress && { backgroundColor: palette.surfaceMuted },
      ]}>
      <View style={styles.leftRow}>
        <View
          style={[
            styles.shiftIconCircle,
            isMorning
              ? { backgroundColor: isDark ? '#3B2D0F' : '#FEF3C7' }
              : { backgroundColor: palette.primaryTint },
          ]}>
          <MaterialCommunityIcons
            name={isMorning ? 'white-balance-sunny' : 'moon-waning-crescent'}
            size={22}
            color={isMorning ? '#F59E0B' : palette.primary}
          />
        </View>

        <View style={styles.textBlock}>
          <View style={styles.titleLine}>
            <Text style={[styles.sessionTitle, { color: palette.textPrimary }]} numberOfLines={1}>
              {sessionLabel}
            </Text>
            {(record.syncStatus === 'failed' || record.syncStatus === 'pending' || record.syncStatus === 'syncing') ? (
              <View style={[styles.statusChip, { backgroundColor: statusMeta.bg }]}>
                <MaterialCommunityIcons
                  name={statusMeta.icon}
                  size={11}
                  color={statusMeta.color}
                />
                <Text style={[styles.statusChipText, { color: statusMeta.color }]}>
                  {statusMeta.label}
                </Text>
              </View>
            ) : !compact ? (
              <View style={[styles.statusChip, { backgroundColor: statusMeta.bg }]}>
                <MaterialCommunityIcons
                  name={statusMeta.icon}
                  size={11}
                  color={statusMeta.color}
                />
                <Text style={[styles.statusChipText, { color: statusMeta.color }]}>
                  {statusMeta.label}
                </Text>
              </View>
            ) : null}
          </View>

          <Text style={[styles.metricsLine, { color: palette.textSecondary }]} numberOfLines={1}>
            {format(t.history.metricsLine, {
              qty: formatLiters(record.quantityLiters),
              fat: formatPercent(record.fatPercent),
              snf: formatPercent(record.snfPercent),
            })}
          </Text>

          {!compact && (record.billNumber || record.entrySource === 'ocr_scan') ? (
            <View style={styles.metaLine}>
              {record.entrySource === 'ocr_scan' || Boolean(record.localImageUri) ? (
                <MaterialCommunityIcons
                  name="camera-document"
                  size={13}
                  color={palette.primary}
                />
              ) : null}
              <Text style={[styles.metaText, { color: palette.textMuted }]} numberOfLines={1}>
                {record.billNumber} • {milkTypeLabel}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.rightCol}>
        <Text style={[styles.amountValue, { color: palette.textPrimary }]}>
          {formatCurrency(record.totalAmount, currencySymbol)}
        </Text>
        <Text style={[styles.dateText, { color: palette.textMuted }]}>
          {formatShortDate(record.collectionDate, t.monthsShort)}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  cardCompact: {
    paddingVertical: 11,
  },
  pressed: {
    backgroundColor: Palette.surfaceMuted,
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  shiftIconCircle: {
    width: 42,
    height: 42,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  morningCircle: {
    backgroundColor: '#FEF3C7',
  },
  eveningCircle: {
    backgroundColor: Palette.primaryTint,
  },
  textBlock: {
    flex: 1,
    gap: 3,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  sessionTitle: {
    ...Typography.cardTitle,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  metricsLine: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.textSecondary,
    fontWeight: '500',
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  metaText: {
    fontSize: 11.5,
    color: Palette.textMuted,
    fontWeight: '500',
  },
  rightCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
  },
  amountValue: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  dateText: {
    fontSize: 11.5,
    color: Palette.textMuted,
    fontWeight: '500',
  },
});
