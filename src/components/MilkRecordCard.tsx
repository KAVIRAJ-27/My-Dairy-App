import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import { getLocalizedMilkType, getLocalizedShift } from '@/i18n';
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
}

export function MilkRecordCard({
  record,
  currencySymbol = '₹',
  onPress,
}: MilkRecordCardProps) {
  const { t } = useLanguage();
  const isMorning = record.shift === 'Morning';
  const shiftLabel = getLocalizedShift(record.shift, t);
  const milkTypeLabel = getLocalizedMilkType(record.milkType, t);

  return (
    <Pressable
      onPress={onPress ? () => onPress(record) : undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${record.billNumber}, ${record.quantityLiters} ${t.common.milkUnitShort}, ${formatCurrency(record.totalAmount, currencySymbol)}`}
      style={({ pressed }) => [
        styles.card,
        CardShadow,
        pressed && onPress && styles.pressed,
      ]}>
      <View style={styles.headerRow}>
        <View style={styles.dateShiftRow}>
          <View
            style={[
              styles.shiftBadge,
              isMorning ? styles.morningBadge : styles.eveningBadge,
            ]}>
            <MaterialCommunityIcons
              name={isMorning ? 'weather-sunny' : 'weather-night'}
              size={14}
              color={isMorning ? Palette.warning : Palette.primaryDark}
            />
            <Text
              style={[
                styles.shiftText,
                { color: isMorning ? Palette.warning : Palette.primaryDark },
              ]}>
              {shiftLabel}
            </Text>
          </View>
          <Text style={styles.dateText}>
            {formatShortDate(record.collectionDate, t.monthsShort)}
          </Text>
        </View>

        <View style={styles.badgesRow}>
          {record.entrySource === 'ocr_scan' || Boolean(record.localImageUri) ? (
            <View style={styles.scannedBadge}>
              <MaterialCommunityIcons
                name="camera-document"
                size={12}
                color={Palette.primary}
              />
              <Text style={styles.scannedBadgeText}>{t.history.filters.Scanned}</Text>
            </View>
          ) : null}

          {record.syncStatus === 'synced' ? (
            <View style={styles.syncedBadge}>
              <MaterialCommunityIcons
                name="cloud-check-outline"
                size={12}
                color={Palette.success}
              />
              <Text style={styles.syncedBadgeText}>{t.common.synced}</Text>
            </View>
          ) : record.syncStatus === 'syncing' ? (
            <View style={styles.pendingBadge}>
              <MaterialCommunityIcons
                name="cloud-sync-outline"
                size={12}
                color={Palette.primary}
              />
              <Text style={styles.pendingBadgeText}>{t.common.syncing}</Text>
            </View>
          ) : record.syncStatus === 'failed' ? (
            <View style={styles.failedBadge}>
              <MaterialCommunityIcons
                name="cloud-alert-outline"
                size={12}
                color={Palette.danger}
              />
              <Text style={styles.failedBadgeText}>{t.history.syncFailedBadge}</Text>
            </View>
          ) : (
            <View style={styles.pendingBadge}>
              <MaterialCommunityIcons
                name="cloud-upload-outline"
                size={12}
                color={Palette.warning}
              />
              <Text style={styles.pendingWarnText}>{t.common.pending}</Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.mainMetricsRow}>
        <View style={styles.metricCol}>
          <Text style={styles.metricCaption}>{t.review.quantity}</Text>
          <Text style={styles.litersValue}>{formatLiters(record.quantityLiters)}</Text>
          <Text style={styles.milkTypeText} numberOfLines={1}>
            {milkTypeLabel}
            {record.billNumber ? ` • ${record.billNumber}` : ''}
          </Text>
        </View>

        <View style={styles.amountCol}>
          <Text style={styles.metricCaption}>{t.review.amount}</Text>
          <Text style={styles.amountValue}>
            {formatCurrency(record.totalAmount, currencySymbol)}
          </Text>
          <Text style={styles.rateText}>
            {record.ratePerLiter !== null
              ? `${formatCurrency(record.ratePerLiter, currencySymbol)}/L`
              : t.review.notPrinted}
          </Text>
        </View>
      </View>

      <View style={styles.qualityRow}>
        <View style={styles.qualityPill}>
          <Text style={styles.qualityLabel}>{t.review.fat.toUpperCase()}</Text>
          <Text style={styles.qualityValue}>{formatPercent(record.fatPercent)}</Text>
        </View>
        <View style={styles.qualityPill}>
          <Text style={styles.qualityLabel}>{t.review.snf.toUpperCase()}</Text>
          <Text style={styles.qualityValue}>{formatPercent(record.snfPercent)}</Text>
        </View>
        <View style={styles.qualityPill}>
          <Text style={styles.qualityLabel}>{t.review.protein.toUpperCase()}</Text>
          <Text style={styles.qualityValue}>{formatPercent(record.proteinPercent)}</Text>
        </View>
        {onPress ? (
          <View style={styles.chevronWrap}>
            <MaterialCommunityIcons
              name="chevron-right"
              size={22}
              color={Palette.primary}
            />
          </View>
        ) : null}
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
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  pressed: {
    backgroundColor: Palette.surfaceMuted,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  dateShiftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  shiftBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  morningBadge: {
    backgroundColor: Palette.warningTint,
  },
  eveningBadge: {
    backgroundColor: Palette.primaryTint,
  },
  shiftText: {
    ...Typography.caption,
    fontWeight: '700',
  },
  dateText: {
    ...Typography.label,
    color: Palette.textPrimary,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexWrap: 'wrap',
  },
  scannedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.primaryTint,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  scannedBadgeText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.primary,
  },
  syncedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.successTint,
    borderWidth: 1,
    borderColor: Palette.successBorder,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  syncedBadgeText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.success,
  },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.warningTint,
    borderWidth: 1,
    borderColor: Palette.warningBorder,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  pendingBadgeText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.primary,
  },
  pendingWarnText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.warning,
  },
  failedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.dangerTint,
    borderWidth: 1,
    borderColor: Palette.dangerBorder,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  failedBadgeText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.danger,
  },
  mainMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  metricCol: {
    flex: 1,
  },
  amountCol: {
    alignItems: 'flex-end',
  },
  metricCaption: {
    ...Typography.caption,
    color: Palette.textMuted,
  },
  litersValue: {
    ...Typography.title,
    fontSize: 22,
    color: Palette.primaryDark,
    marginTop: 2,
  },
  milkTypeText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  amountValue: {
    ...Typography.title,
    fontSize: 22,
    color: Palette.success,
    marginTop: 2,
  },
  rateText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  qualityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
  },
  qualityPill: {
    flex: 1,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radii.sm,
    paddingVertical: 6,
    paddingHorizontal: Spacing.sm,
    alignItems: 'center',
  },
  qualityLabel: {
    ...Typography.caption,
    fontSize: 10,
    color: Palette.textMuted,
    fontWeight: '700',
  },
  qualityValue: {
    ...Typography.label,
    color: Palette.textPrimary,
    marginTop: 1,
  },
  chevronWrap: {
    paddingLeft: Spacing.xs,
    justifyContent: 'center',
  },
});
