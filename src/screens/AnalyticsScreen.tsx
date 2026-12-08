import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/AppHeader';
import { DemoBanner } from '@/components/DemoBanner';
import { ScreenContainer } from '@/components/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateView';
import { SummaryCard } from '@/components/SummaryCard';
import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useDairy } from '@/context/DairyContext';
import { formatCurrency, formatLiters, formatPercent } from '@/services/analytics';

export default function AnalyticsScreen() {
  const router = useRouter();
  const {
    records,
    profile,
    analytics,
    dashboard,
    isLoading,
    error,
    refreshData,
    restoreDemoData,
  } = useDairy();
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
          title="Analytics"
          subtitle="Milk Quality & Earnings"
        />
      }>
      {isLoading ? (
        <LoadingState message="Calculating dairy analytics..." />
      ) : error ? (
        <View style={styles.paddedWrap}>
          <ErrorState message={error} onRetry={() => void refreshData()} />
        </View>
      ) : records.length === 0 ? (
        <View style={styles.paddedWrap}>
          <EmptyState
            icon="chart-bar"
            title="No Data to Analyze"
            message="Add milk bill entries or restore the sample demo data to view Fat, SNF, volume, and earnings insights."
            actionLabel="Add Manual Bill"
            onAction={() =>
              router.push({ pathname: '/review-bill', params: { mode: 'new' } })
            }
            secondaryLabel="Restore Demo Data"
            onSecondaryAction={() => void restoreDemoData()}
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
          {dashboard.demoCount > 0 ? (
            <DemoBanner
              title="Includes Sample Demo Data"
              message={`Analytics currently combine ${dashboard.demoCount} demo sample bill(s) and ${dashboard.localSavedCount} local entry(ies).`}
            />
          ) : null}

          <View style={styles.gridRow}>
            <SummaryCard
              title="Total Earnings"
              value={formatCurrency(analytics.totalEarnings, profile.currencySymbol)}
              subtitle={`Best bill: ${formatCurrency(analytics.highestPayment, profile.currencySymbol)}`}
              icon="cash-check"
              tone="green"
              style={styles.gridCard}
            />
            <SummaryCard
              title="Total Volume"
              value={formatLiters(analytics.totalLiters)}
              subtitle={`Avg ${formatCurrency(analytics.averageRate, profile.currencySymbol)}/L`}
              icon="water-outline"
              tone="blue"
              style={styles.gridCard}
            />
          </View>

          <View style={styles.gridRow}>
            <SummaryCard
              title="Average Fat"
              value={formatPercent(analytics.averageFat)}
              subtitle={`Avg SNF: ${formatPercent(analytics.averageSnf)}`}
              icon="percent-outline"
              tone="blue"
              style={styles.gridCard}
            />
            <SummaryCard
              title="Average Protein"
              value={formatPercent(analytics.averageProtein)}
              subtitle="When printed on bill"
              icon="flask-outline"
              tone="neutral"
              style={styles.gridCard}
            />
          </View>

          <View style={[styles.sectionCard, CardShadow]}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.sectionTitle}>Daily Milk Supplied (Recent Days)</Text>
              <Text style={styles.unitHint}>Liters</Text>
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
            <Text style={styles.sectionTitle}>Morning vs Evening Shift</Text>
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
                      <Text style={styles.breakdownName}>{item.shift} Shift</Text>
                      <Text style={styles.breakdownSub}>
                        {item.billCount} bill(s) • Avg Fat {formatPercent(item.averageFat)}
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
            <Text style={styles.sectionTitle}>Milk Type Breakdown</Text>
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
                    <Text style={styles.breakdownName}>{item.milkType} Milk</Text>
                    <Text style={styles.breakdownSub}>{item.billCount} bill(s)</Text>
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
