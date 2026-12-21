import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/AppHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateView';
import { SummaryCard } from '@/components/SummaryCard';
import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
import { getLocalizedMilkType, getLocalizedShift } from '@/i18n';
import { formatCurrency, formatLiters, formatPercent } from '@/services/analytics';

export default function AnalyticsScreen() {
  const router = useRouter();
  const { t, format } = useLanguage();
  const { records, profile, analytics, isLoading, error, refreshData } = useDairy();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  };

  const maxDailyLiters = Math.max(
    ...analytics.dailySeries.map((point) => point.liters),
    1
  );

  return (
    <ScreenContainer
      header={
        <AppHeader
          title={t.analytics.headerTitle}
          subtitle={format(t.analytics.recordCount, { count: records.length })}
        />
      }>
      {isLoading ? (
        <LoadingState message={t.analytics.calculating} />
      ) : error ? (
        <View style={styles.paddedWrap}>
          <ErrorState message={error} onRetry={() => void refreshData()} />
        </View>
      ) : records.length === 0 ? (
        <View style={styles.paddedWrap}>
          <EmptyState
            icon="chart-bar"
            title={t.analytics.emptyTitle}
            message={t.analytics.emptyMessage}
            actionLabel={t.analytics.addManualBill}
            onAction={() =>
              router.push({ pathname: '/review-bill', params: { mode: 'new' } })
            }
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void handleRefresh()}
              colors={[Palette.primary]}
              tintColor={Palette.primary}
            />
          }>
          <View style={styles.gridRow}>
            <SummaryCard
              title={t.home.totalEarnings}
              value={formatCurrency(analytics.totalEarnings, profile.currencySymbol)}
              subtitle={formatCurrency(analytics.highestPayment, profile.currencySymbol)}
              icon="cash-check"
              tone="green"
              style={styles.gridCard}
            />
            <SummaryCard
              title={t.analytics.totalMilk}
              value={formatLiters(analytics.totalLiters)}
              subtitle={`${formatCurrency(analytics.averageRate, profile.currencySymbol)}/L`}
              icon="water-outline"
              tone="blue"
              style={styles.gridCard}
            />
          </View>

          <View style={styles.gridRow}>
            <SummaryCard
              title={t.analytics.avgFat}
              value={formatPercent(analytics.averageFat)}
              subtitle={`${t.analytics.avgSnf}: ${formatPercent(analytics.averageSnf)}`}
              icon="percent-outline"
              tone="blue"
              style={styles.gridCard}
            />
            <SummaryCard
              title={t.review.protein}
              value={formatPercent(analytics.averageProtein)}
              subtitle={t.review.notPrinted}
              icon="flask-outline"
              tone="neutral"
              style={styles.gridCard}
            />
          </View>

          <View style={[styles.sectionCard, CardShadow]}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.sectionTitle}>{t.analytics.milkQtyAverages}</Text>
              <Text style={styles.unitHint}>{t.common.milkUnitShort}</Text>
            </View>

            <View style={styles.barsList}>
              {analytics.dailySeries.map((point) => {
                const widthPct = Math.max(
                  Math.round((point.liters / maxDailyLiters) * 100),
                  8
                );
                return (
                  <View key={point.date} style={styles.barRow}>
                    <Text style={styles.barDateLabel}>{point.shortLabel}</Text>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${widthPct}%` }]} />
                    </View>
                    <View style={styles.barValuesCol}>
                      <Text style={styles.barLiters}>{formatLiters(point.liters)}</Text>
                      <Text style={styles.barEarnings}>
                        {formatCurrency(point.earnings, profile.currencySymbol)}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={[styles.sectionCard, CardShadow]}>
            <Text style={styles.sectionTitle}>{t.review.session}</Text>
            {analytics.shiftBreakdown.map((item) => {
              const isMorning = item.shift === 'Morning';
              return (
                <View key={item.shift} style={styles.breakdownRow}>
                  <View style={styles.breakdownLeft}>
                    <View
                      style={[
                        styles.breakdownIcon,
                        {
                          backgroundColor: isMorning
                            ? Palette.warningTint
                            : Palette.primaryTint,
                        },
                      ]}>
                      <MaterialCommunityIcons
                        name={isMorning ? 'weather-sunny' : 'weather-night'}
                        size={18}
                        color={isMorning ? Palette.warning : Palette.primaryDark}
                      />
                    </View>
                    <View>
                      <Text style={styles.breakdownName}>
                        {getLocalizedShift(item.shift, t)}
                      </Text>
                      <Text style={styles.breakdownSub}>
                        {format(t.analytics.recordCount, { count: item.billCount })} •{' '}
                        {t.analytics.avgFat} {formatPercent(item.averageFat)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.breakdownRight}>
                    <Text style={styles.breakdownPrimary}>
                      {formatLiters(item.totalLiters)}
                    </Text>
                    <Text style={styles.breakdownEarnings}>
                      {formatCurrency(item.totalEarnings, profile.currencySymbol)}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={[styles.sectionCard, CardShadow]}>
            <Text style={styles.sectionTitle}>{t.review.milkTypeLabel}</Text>
            {analytics.milkTypeBreakdown.map((item) => (
              <View key={item.milkType} style={styles.breakdownRow}>
                <View style={styles.breakdownLeft}>
                  <View
                    style={[
                      styles.breakdownIcon,
                      { backgroundColor: Palette.primaryTint },
                    ]}>
                    <MaterialCommunityIcons
                      name="cow"
                      size={18}
                      color={Palette.primary}
                    />
                  </View>
                  <View>
                    <Text style={styles.breakdownName}>
                      {getLocalizedMilkType(item.milkType, t)}
                    </Text>
                    <Text style={styles.breakdownSub}>
                      {format(t.analytics.recordCount, { count: item.billCount })}
                    </Text>
                  </View>
                </View>
                <View style={styles.breakdownRight}>
                  <Text style={styles.breakdownPrimary}>
                    {formatLiters(item.totalLiters)}
                  </Text>
                  <Text style={styles.breakdownEarnings}>
                    {formatCurrency(item.totalEarnings, profile.currencySymbol)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  paddedWrap: {
    flex: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxxl,
  },
  gridRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  gridCard: {
    flex: 1,
  },
  sectionCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
  },
  unitHint: {
    ...Typography.caption,
    color: Palette.textMuted,
    fontWeight: '700',
  },
  barsList: {
    gap: Spacing.md,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  barDateLabel: {
    width: 52,
    ...Typography.caption,
    color: Palette.textSecondary,
    fontWeight: '600',
  },
  barTrack: {
    flex: 1,
    height: 14,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: Radii.pill,
    backgroundColor: Palette.primary,
  },
  barValuesCol: {
    width: 84,
    alignItems: 'flex-end',
  },
  barLiters: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '700',
  },
  barEarnings: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.success,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    gap: Spacing.md,
  },
  breakdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    flex: 1,
  },
  breakdownIcon: {
    width: 38,
    height: 38,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownName: {
    ...Typography.cardTitle,
    color: Palette.textPrimary,
  },
  breakdownSub: {
    ...Typography.caption,
    color: Palette.textSecondary,
  },
  breakdownRight: {
    alignItems: 'flex-end',
  },
  breakdownPrimary: {
    ...Typography.label,
    color: Palette.primaryDark,
    fontWeight: '700',
  },
  breakdownEarnings: {
    ...Typography.caption,
    color: Palette.success,
    fontWeight: '600',
  },
});
