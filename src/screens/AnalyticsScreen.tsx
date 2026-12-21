import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ScreenContainer } from '@/components/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateView';
import { TrendLineChart } from '@/components/TrendLineChart';
import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import {
  buildAnalyticsChartSeries,
  computeAnalyticsSummary,
  computeMonthlyHeroSummary,
  filterRecordsByPeriod,
  formatCurrency,
  formatLiters,
  formatPercent,
  type AnalyticsPeriod,
} from '@/services/analytics';

const PERIOD_IDS: AnalyticsPeriod[] = ['this_month', 'last_3_months', 'this_year'];

export default function AnalyticsScreen() {
  const router = useRouter();
  const { t, format } = useLanguage();
  const { palette } = useTheme();
  const {
    records,
    profile,
    isLoading,
    error,
    refreshData,
  } = useDairy();

  const [period, setPeriod] = useState<AnalyticsPeriod>('this_month');
  const [refreshing, setRefreshing] = useState(false);

  const periodRecords = useMemo(
    () => filterRecordsByPeriod(records, period),
    [records, period]
  );

  const periodAnalytics = useMemo(
    () => computeAnalyticsSummary(periodRecords),
    [periodRecords]
  );

  const monthlyHero = useMemo(
    () => computeMonthlyHeroSummary(records, undefined, t.monthsShort),
    [records, t.monthsShort]
  );

  const chartSeries = useMemo(
    () => buildAnalyticsChartSeries(periodRecords, period, t.monthsShort),
    [periodRecords, period, t.monthsShort]
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  };

  const earningsCardTitle =
    period === 'this_month'
      ? t.analytics.monthlyEarnings
      : period === 'last_3_months'
        ? t.analytics.last3MonthsEarnings
        : t.analytics.yearlyEarnings;

  return (
    <ScreenContainer
      header={
        <View
          style={[
            styles.whiteHeader,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}>
          <View style={styles.headerTitleGroup}>
            <MaterialCommunityIcons
              name="chart-line"
              size={22}
              color={palette.primary}
            />
            <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>
              {t.analytics.headerTitle}
            </Text>
          </View>
          <Text style={[styles.headerSubtitle, { color: palette.textSecondary }]}>
            {format(t.analytics.recordCount, { count: periodRecords.length })}
          </Text>
        </View>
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
            actionLabel={t.home.scanMilkBill}
            onAction={() => router.push('/scan-bill')}
            secondaryLabel={t.analytics.addManualBill}
            onSecondaryAction={() =>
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
          {/* Period Filter Pills matching reference */}
          <View style={styles.periodRow}>
            {PERIOD_IDS.map((periodId) => {
              const active = period === periodId;
              return (
                <Pressable
                  key={periodId}
                  onPress={() => setPeriod(periodId)}
                  accessibilityRole="button"
                  style={[styles.periodPill, active && styles.periodPillActive]}>
                  <Text
                    style={[
                      styles.periodPillText,
                      active && styles.periodPillTextActive,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}>
                    {t.analytics.periods[periodId]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {periodRecords.length === 0 ? (
            <EmptyState
              icon="calendar-month-outline"
              title={t.analytics.noPeriodTitle}
              message={t.analytics.noPeriodMessage}
              actionLabel={t.analytics.addManualBill}
              onAction={() =>
                router.push({ pathname: '/review-bill', params: { mode: 'new' } })
              }
            />
          ) : (
            <>
              {/* Earnings Trend Card */}
              <View
                style={[
                  styles.chartCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                  CardShadow,
                ]}>
                <Text style={[styles.cardHeading, { color: palette.textPrimary }]}>
                  {earningsCardTitle}
                </Text>

                <View style={styles.earningsTopRow}>
                  <Text style={[styles.bigEarnings, { color: palette.primaryDark }]}>
                    {formatCurrency(
                      periodAnalytics.totalEarnings,
                      profile.currencySymbol
                    )}
                  </Text>

                  {period === 'this_month' && monthlyHero.growthPercent !== null ? (
                    <View
                      style={[
                        styles.growthBadge,
                        monthlyHero.growthPercent < 0 && styles.growthBadgeDown,
                      ]}>
                      <MaterialCommunityIcons
                        name={
                          monthlyHero.growthPercent >= 0
                            ? 'arrow-up'
                            : 'arrow-down'
                        }
                        size={14}
                        color={
                          monthlyHero.growthPercent >= 0
                            ? Palette.success
                            : Palette.danger
                        }
                      />
                      <Text
                        style={[
                          styles.growthBadgeText,
                          monthlyHero.growthPercent < 0 && {
                            color: Palette.danger,
                          },
                        ]}>
                        {Math.abs(monthlyHero.growthPercent)}%
                      </Text>
                    </View>
                  ) : null}
                </View>

                <TrendLineChart
                  labels={chartSeries.labels}
                  height={146}
                  yAxisFormatter={(val) =>
                    val >= 1000
                      ? `${profile.currencySymbol}${(val / 1000).toFixed(1)}k`
                      : `${profile.currencySymbol}${Math.round(val)}`
                  }
                  valueFormatter={(val) =>
                    formatCurrency(val, profile.currencySymbol)
                  }
                  series={[
                    {
                      label: t.analytics.earnings,
                      color: Palette.primary,
                      data: chartSeries.earningsSeries,
                      fillArea: true,
                    },
                  ]}
                />
              </View>

              {/* Milk Quality Trend Card (Fat green & SNF blue) */}
              <View
                style={[
                  styles.chartCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                  CardShadow,
                ]}>
                <View style={styles.qualityHeaderRow}>
                  <Text style={[styles.cardHeading, { color: palette.textPrimary }]}>
                    {t.analytics.milkQualityTrend}
                  </Text>
                  <View style={styles.legendRow}>
                    <View style={styles.legendItem}>
                      <View
                        style={[styles.legendDot, { backgroundColor: palette.success }]}
                      />
                      <Text style={[styles.legendLabel, { color: palette.textSecondary }]}>
                        {t.analytics.fat}
                      </Text>
                    </View>
                    <View style={styles.legendItem}>
                      <View
                        style={[styles.legendDot, { backgroundColor: palette.primary }]}
                      />
                      <Text style={[styles.legendLabel, { color: palette.textSecondary }]}>
                        {t.analytics.snf}
                      </Text>
                    </View>
                  </View>
                </View>

                <TrendLineChart
                  labels={chartSeries.labels}
                  height={146}
                  yAxisFormatter={(val) => `${val.toFixed(0)}%`}
                  valueFormatter={(val) => `${val.toFixed(1)}%`}
                  series={[
                    {
                      label: t.analytics.snf,
                      color: Palette.primary,
                      data: chartSeries.snfSeries,
                    },
                    {
                      label: t.analytics.fat,
                      color: Palette.success,
                      data: chartSeries.fatSeries,
                    },
                  ]}
                />
              </View>

              {/* Milk Quantity & Quality Stats Card */}
              <View style={[styles.statsCard, CardShadow]}>
                <Text style={styles.cardHeading}>{t.analytics.milkQtyAverages}</Text>

                <View style={styles.statsGrid}>
                  <View style={[styles.statBox, { backgroundColor: Palette.successTint }]}>
                    <Text style={styles.statLabel}>{t.analytics.totalMilk}</Text>
                    <Text style={[styles.statVal, { color: Palette.success }]}>
                      {formatLiters(periodAnalytics.totalLiters)}
                    </Text>
                  </View>

                  <View style={[styles.statBox, { backgroundColor: Palette.primaryTint }]}>
                    <Text style={styles.statLabel}>{t.analytics.avgRatePerL}</Text>
                    <Text style={[styles.statVal, { color: Palette.primaryDark }]}>
                      {formatCurrency(
                        periodAnalytics.averageRate,
                        profile.currencySymbol
                      )}
                    </Text>
                  </View>

                  <View style={[styles.statBox, { backgroundColor: Palette.surfaceMuted }]}>
                    <Text style={styles.statLabel}>{t.analytics.avgFat}</Text>
                    <Text style={styles.statVal}>
                      {formatPercent(periodAnalytics.averageFat)}
                    </Text>
                  </View>

                  <View style={[styles.statBox, { backgroundColor: Palette.surfaceMuted }]}>
                    <Text style={styles.statLabel}>{t.analytics.avgSnf}</Text>
                    <Text style={styles.statVal}>
                      {formatPercent(periodAnalytics.averageSnf)}
                    </Text>
                  </View>
                </View>

                {periodAnalytics.shiftBreakdown.length > 0 ? (
                  <View style={styles.shiftSection}>
                    {periodAnalytics.shiftBreakdown.map((item) => {
                      const isMorning = item.shift === 'Morning';
                      return (
                        <View key={item.shift} style={styles.shiftRow}>
                          <View style={styles.shiftLeft}>
                            <MaterialCommunityIcons
                              name={
                                isMorning
                                  ? 'white-balance-sunny'
                                  : 'moon-waning-crescent'
                              }
                              size={18}
                              color={isMorning ? '#F59E0B' : Palette.primary}
                            />
                            <Text style={styles.shiftName}>
                              {isMorning ? t.shifts.morningShift : t.shifts.eveningShift}
                            </Text>
                            <Text style={styles.shiftCount}>
                              ({item.billCount})
                            </Text>
                          </View>
                          <Text style={styles.shiftSummary}>
                            {formatLiters(item.totalLiters)} •{' '}
                            {formatCurrency(
                              item.totalEarnings,
                              profile.currencySymbol
                            )}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            </>
          )}
        </ScrollView>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  whiteHeader: {
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 14,
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  headerTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  headerSubtitle: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textMuted,
  },
  paddedWrap: {
    flex: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl,
  },
  periodRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  periodPill: {
    flex: 1,
    minHeight: 40,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
  },
  periodPillActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  periodPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  periodPillTextActive: {
    color: Palette.white,
    fontWeight: '700',
  },
  chartCard: {
    backgroundColor: Palette.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardHeading: {
    ...Typography.sectionTitle,
    fontSize: 16.5,
    color: Palette.textPrimary,
  },
  earningsTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  bigEarnings: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    color: Palette.textPrimary,
    letterSpacing: -0.4,
  },
  growthBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Palette.successTint,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  growthBadgeDown: {
    backgroundColor: Palette.dangerTint,
  },
  growthBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.success,
  },
  qualityHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  statsCard: {
    backgroundColor: Palette.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  statBox: {
    width: '48.5%',
    borderRadius: 14,
    padding: Spacing.md,
    gap: 4,
  },
  statLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  statVal: {
    fontSize: 19,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  shiftSection: {
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    paddingTop: Spacing.sm,
    gap: Spacing.sm,
  },
  shiftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shiftLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  shiftName: {
    fontSize: 14,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  shiftCount: {
    fontSize: 12.5,
    color: Palette.textMuted,
  },
  shiftSummary: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.primaryDark,
  },
});
