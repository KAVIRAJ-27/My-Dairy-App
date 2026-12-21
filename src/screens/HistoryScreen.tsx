import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { MilkRecordCard } from '@/components/MilkRecordCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateView';
import {
  CardShadow,
  Palette,
  Radii,
  Spacing,
  TouchTargets,
  Typography,
} from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import {
  formatCurrency,
  formatLiters,
  formatMonthYearLabel,
  formatShortDate,
} from '@/services/analytics';
import type { HistoryFilter, MilkBillRecord } from '@/types/dairy';

type GranularityTab = 'Daily' | 'Monthly' | 'Yearly';

const GRANULARITY_TABS: GranularityTab[] = ['Daily', 'Monthly', 'Yearly'];
const FILTERS: HistoryFilter[] = [
  'All',
  'Scanned',
  'Pending',
  'Synced',
  'Morning',
  'Evening',
];

export default function HistoryScreen() {
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const { t, format } = useLanguage();
  const { palette } = useTheme();
  const {
    records,
    profile,
    dashboard,
    cloudSync,
    isLoading,
    error,
    refreshData,
    syncNow,
  } = useDairy();

  const [granularity, setGranularity] = useState<GranularityTab>('Daily');
  const [periodCursorByTab, setPeriodCursorByTab] = useState<Record<GranularityTab, number>>({
    Daily: 0,
    Monthly: 0,
    Yearly: 0,
  });
  const [showAllDates, setShowAllDates] = useState(false);
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<HistoryFilter>('All');
  const [refreshing, setRefreshing] = useState(false);

  // Ordered newest-first unique period keys for Daily, Monthly, Yearly tabs
  const periodKeys = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const sorted = [...records].sort((a, b) =>
      b.collectionDate.localeCompare(a.collectionDate)
    );
    for (const r of sorted) {
      const key =
        granularity === 'Daily'
          ? r.collectionDate
          : granularity === 'Monthly'
            ? r.collectionDate.slice(0, 7)
            : r.collectionDate.slice(0, 4);
      if (!seen.has(key)) {
        seen.add(key);
        list.push(key);
      }
    }
    return list;
  }, [records, granularity]);

  const currentIndex = Math.min(
    periodCursorByTab[granularity] ?? 0,
    Math.max(periodKeys.length - 1, 0)
  );
  const activePeriodKey = periodKeys[currentIndex] ?? null;

  const activePeriodLabel = useMemo(() => {
    if (showAllDates || !activePeriodKey) {
      return t.history.allDates;
    }
    if (granularity === 'Daily') {
      return formatShortDate(activePeriodKey, t.monthsShort);
    }
    if (granularity === 'Monthly') {
      return formatMonthYearLabel(activePeriodKey, t.monthsShort);
    }
    return activePeriodKey;
  }, [showAllDates, activePeriodKey, granularity, t.history.allDates, t.monthsShort]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((record) => {
      if (!showAllDates && activePeriodKey) {
        if (granularity === 'Daily' && record.collectionDate !== activePeriodKey) {
          return false;
        }
        if (
          granularity === 'Monthly' &&
          !record.collectionDate.startsWith(activePeriodKey)
        ) {
          return false;
        }
        if (
          granularity === 'Yearly' &&
          !record.collectionDate.startsWith(activePeriodKey)
        ) {
          return false;
        }
      }

      if (activeFilter === 'Morning' && record.shift !== 'Morning') return false;
      if (activeFilter === 'Evening' && record.shift !== 'Evening') return false;
      if (
        activeFilter === 'Scanned' &&
        record.entrySource !== 'ocr_scan' &&
        !record.localImageUri
      ) {
        return false;
      }
      if (activeFilter === 'Pending') {
        if (
          record.isDemo ||
          (record.syncStatus !== 'pending' &&
            record.syncStatus !== 'syncing' &&
            record.syncStatus !== 'failed')
        ) {
          return false;
        }
      }
      if (activeFilter === 'Synced') {
        if (record.isDemo || record.syncStatus !== 'synced') {
          return false;
        }
      }

      if (!q) return true;
      return (
        record.billNumber.toLowerCase().includes(q) ||
        record.societyName.toLowerCase().includes(q) ||
        record.collectionDate.toLowerCase().includes(q) ||
        record.milkType.toLowerCase().includes(q) ||
        record.farmerName.toLowerCase().includes(q)
      );
    });
  }, [records, showAllDates, activePeriodKey, granularity, activeFilter, searchQuery]);

  const periodTotals = useMemo(() => {
    let totalLiters = 0;
    let totalEarnings = 0;
    for (const r of filteredRecords) {
      totalLiters += r.quantityLiters;
      totalEarnings += r.totalAmount;
    }
    return { totalLiters, totalEarnings };
  }, [filteredRecords]);

  // "Previous" button moves backward in time (higher index in newest-first array)
  const canGoOlder = !showAllDates && currentIndex < periodKeys.length - 1;
  // "Next" button moves forward in time (lower index in newest-first array)
  const canGoNewer = !showAllDates && currentIndex > 0;

  const handleStepOlder = () => {
    if (!canGoOlder) return;
    setPeriodCursorByTab((prev) => ({
      ...prev,
      [granularity]: currentIndex + 1,
    }));
  };

  const handleStepNewer = () => {
    if (!canGoNewer) return;
    setPeriodCursorByTab((prev) => ({
      ...prev,
      [granularity]: currentIndex - 1,
    }));
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleOpenRecord = (record: MilkBillRecord) => {
    router.push({ pathname: '/review-bill', params: { id: record.id } });
  };

  const hasFiltersActive =
    activeFilter !== 'All' || searchQuery.trim().length > 0 || showAllDates;

  return (
    <ScreenContainer
      header={
        <AppHeader
          title={t.history.headerTitle}
          rightElement={
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => setShowFilterBar((prev) => !prev)}
                accessibilityRole="button"
                accessibilityLabel={t.history.toggleFiltersA11y}
                style={({ pressed }) => [
                  styles.iconCircleBtn,
                  showFilterBar && styles.iconCircleBtnActive,
                  pressed && styles.pressed,
                ]}>
                <MaterialCommunityIcons
                  name="filter-variant"
                  size={20}
                  color={Palette.white}
                />
              </Pressable>
              <Pressable
                onPress={() => setShowAllDates((prev) => !prev)}
                accessibilityRole="button"
                accessibilityLabel={
                  showAllDates
                    ? t.history.filterByDateA11y
                    : t.history.showAllDatesA11y
                }
                style={({ pressed }) => [
                  styles.iconCircleBtn,
                  showAllDates && styles.iconCircleBtnActive,
                  pressed && styles.pressed,
                ]}>
                <MaterialCommunityIcons
                  name="calendar-month-outline"
                  size={20}
                  color={Palette.white}
                />
              </Pressable>
            </View>
          }
        />
      }>
      {isLoading ? (
        <LoadingState message={t.history.loadingHistory} />
      ) : error ? (
        <View style={styles.paddedWrap}>
          <ErrorState message={error} onRetry={() => void refreshData()} />
        </View>
      ) : (
        <View style={styles.container}>
          {/* Daily / Monthly / Yearly Segmented Tabs matching reference */}
          <View
            style={[
              styles.segmentedBar,
              {
                backgroundColor: palette.surface,
                borderBottomColor: palette.border,
              },
            ]}>
            {GRANULARITY_TABS.map((tab) => {
              const active = granularity === tab;
              return (
                <Pressable
                  key={tab}
                  onPress={() => {
                    setGranularity(tab);
                    setShowAllDates(false);
                  }}
                  accessibilityRole="button"
                  style={styles.segmentTab}>
                  <Text
                    style={[
                      styles.segmentTabText,
                      { color: active ? palette.primaryDark : palette.textSecondary },
                      active && styles.segmentTabTextActive,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}>
                    {t.history.tabs[tab]}
                  </Text>
                  {active ? (
                    <View
                      style={[
                        styles.segmentIndicator,
                        { backgroundColor: palette.primary },
                      ]}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          <FlatList
            data={filteredRecords}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void handleRefresh()}
                colors={[palette.primary]}
                tintColor={palette.primary}
              />
            }
            ListHeaderComponent={
              <View style={styles.listHeaderWrap}>
                {/* Date Navigator Card */}
                {records.length > 0 ? (
                  <View
                    style={[
                      styles.dateNavigatorCard,
                      { backgroundColor: palette.surface, borderColor: palette.border },
                      CardShadow,
                    ]}>
                    <Pressable
                      onPress={handleStepOlder}
                      disabled={!canGoOlder}
                      accessibilityRole="button"
                      accessibilityLabel={t.history.prevPeriodA11y}
                      hitSlop={10}
                      style={[
                        styles.navArrowBtn,
                        !canGoOlder && styles.navArrowDisabled,
                      ]}>
                      <MaterialCommunityIcons
                        name="chevron-left"
                        size={24}
                        color={canGoOlder ? Palette.primary : Palette.borderStrong}
                      />
                    </Pressable>

                    <Pressable
                      onPress={() => setShowAllDates((prev) => !prev)}
                      accessibilityRole="button"
                      style={styles.dateCenterBtn}>
                      <Text style={styles.dateCenterText}>{activePeriodLabel}</Text>
                      {showAllDates ? (
                        <Text style={styles.dateSubHint}>
                          {format(t.history.showingAllBills, { count: records.length })}
                        </Text>
                      ) : periodKeys.length > 1 ? (
                        <Text style={styles.dateSubHint}>{t.history.tapDateShowAll}</Text>
                      ) : null}
                    </Pressable>

                    <Pressable
                      onPress={handleStepNewer}
                      disabled={!canGoNewer}
                      accessibilityRole="button"
                      accessibilityLabel={t.history.nextPeriodA11y}
                      hitSlop={10}
                      style={[
                        styles.navArrowBtn,
                        !canGoNewer && styles.navArrowDisabled,
                      ]}>
                      <MaterialCommunityIcons
                        name="chevron-right"
                        size={24}
                        color={canGoNewer ? Palette.primary : Palette.borderStrong}
                      />
                    </Pressable>
                  </View>
                ) : null}

                {/* Collapsible Search & Status Filter Bar */}
                {showFilterBar ? (
                  <View style={[styles.filterDrawer, CardShadow]}>
                    <View style={styles.searchBox}>
                      <MaterialCommunityIcons
                        name="magnify"
                        size={20}
                        color={Palette.textMuted}
                      />
                      <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder={t.history.searchPlaceholder}
                        placeholderTextColor={Palette.textMuted}
                        style={styles.searchInput}
                        returnKeyType="search"
                      />
                      {searchQuery.length > 0 ? (
                        <Pressable
                          onPress={() => setSearchQuery('')}
                          accessibilityRole="button"
                          accessibilityLabel={t.history.clearSearchA11y}>
                          <MaterialCommunityIcons
                            name="close-circle"
                            size={18}
                            color={Palette.textMuted}
                          />
                        </Pressable>
                      ) : null}
                    </View>

                    <View style={styles.filterRow}>
                      {FILTERS.map((filter) => {
                        const selected = activeFilter === filter;
                        return (
                          <Pressable
                            key={filter}
                            onPress={() => setActiveFilter(filter)}
                            accessibilityRole="button"
                            style={[
                              styles.filterChip,
                              selected && styles.filterChipSelected,
                            ]}>
                            <Text
                              style={[
                                styles.filterChipText,
                                selected && styles.filterChipTextSelected,
                              ]}>
                              {t.history.filters[filter]}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ) : null}

                {/* Sync Pending / Failed Banner */}
                {isSignedIn &&
                (dashboard.pendingSyncCount > 0 ||
                  dashboard.failedSyncCount > 0 ||
                  cloudSync.lastError) ? (
                  <View style={[styles.syncHeaderCard, CardShadow]}>
                    <View style={styles.syncHeaderTextWrap}>
                      <Text style={styles.syncHeaderTitle}>
                        {dashboard.failedSyncCount > 0
                          ? format(t.history.failedSyncBills, {
                              count: dashboard.failedSyncCount,
                            })
                          : format(t.history.pendingSyncBills, {
                              count: dashboard.pendingSyncCount,
                            })}
                      </Text>
                      <Text style={styles.syncHeaderSub}>
                        {cloudSync.lastError ??
                          (cloudSync.isOnline === false
                            ? t.history.offlineAutoRetry
                            : t.history.tapToUpload)}
                      </Text>
                    </View>
                    <AppButton
                      label={
                        cloudSync.isSyncing
                          ? t.common.syncing
                          : dashboard.failedSyncCount > 0
                            ? t.history.retryFailedSync
                            : t.common.syncNow
                      }
                      icon="cloud-sync-outline"
                      variant={dashboard.failedSyncCount > 0 ? 'primary' : 'success'}
                      loading={cloudSync.isSyncing}
                      onPress={() => void syncNow()}
                    />
                  </View>
                ) : null}
              </View>
            }
            ListEmptyComponent={
              records.length === 0 ? (
                <EmptyState
                  icon="history"
                  title={t.history.emptyTitle}
                  message={t.history.emptyMessage}
                  actionLabel={t.home.scanMilkBill}
                  onAction={() => router.push('/scan-bill')}
                  secondaryLabel={t.history.addManualBill}
                  onSecondaryAction={() =>
                    router.push({ pathname: '/review-bill', params: { mode: 'new' } })
                  }
                />
              ) : (
                <EmptyState
                  icon="filter-remove-outline"
                  title={t.history.noMatchingTitle}
                  message={t.history.noMatchingMessage}
                  actionLabel={
                    hasFiltersActive
                      ? t.history.showAllRecords
                      : t.history.addManualBill
                  }
                  onAction={() => {
                    if (hasFiltersActive) {
                      setSearchQuery('');
                      setActiveFilter('All');
                      setShowAllDates(true);
                    } else {
                      router.push({ pathname: '/review-bill', params: { mode: 'new' } });
                    }
                  }}
                />
              )
            }
            ListFooterComponent={
              records.length > 0 ? (
                <View style={styles.footerBlock}>
                  {/* Period Total Milk & Total Earnings Dual Cards matching reference */}
                  <View style={styles.totalsRow}>
                    <View style={[styles.totalBoxGreen, CardShadow]}>
                      <View style={styles.totalIconCircle}>
                        <MaterialCommunityIcons
                          name="pail-outline"
                          size={22}
                          color={Palette.success}
                        />
                      </View>
                      <View style={styles.totalTextCol}>
                        <Text style={styles.totalBoxLabel}>{t.history.totalMilk}</Text>
                        <Text
                          style={styles.totalBoxValueDark}
                          numberOfLines={1}
                          adjustsFontSizeToFit>
                          {formatLiters(periodTotals.totalLiters)}
                        </Text>
                      </View>
                    </View>

                    <View style={[styles.totalBoxGreen, CardShadow]}>
                      <View style={styles.totalIconCircle}>
                        <Text style={styles.totalRupeeSymbol}>
                          {profile.currencySymbol}
                        </Text>
                      </View>
                      <View style={styles.totalTextCol}>
                        <Text style={styles.totalBoxLabel}>{t.history.totalEarnings}</Text>
                        <Text
                          style={styles.totalBoxValueGreen}
                          numberOfLines={1}
                          adjustsFontSizeToFit>
                          {formatCurrency(
                            periodTotals.totalEarnings,
                            profile.currencySymbol
                          )}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <AppButton
                    label={t.history.downloadCsv}
                    icon="tray-arrow-down"
                    variant="outline"
                    onPress={() => router.push('/export-records')}
                  />
                </View>
              ) : undefined
            }
            renderItem={({ item }) => (
              <MilkRecordCard
                record={item}
                currencySymbol={profile.currencySymbol}
                onPress={handleOpenRecord}
              />
            )}
          />
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  paddedWrap: {
    flex: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  iconCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.34)',
  },
  segmentedBar: {
    flexDirection: 'row',
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  segmentTab: {
    flex: 1,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  segmentTabText: {
    fontSize: 15,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  segmentTabTextActive: {
    color: Palette.primary,
    fontWeight: '700',
  },
  segmentIndicator: {
    position: 'absolute',
    bottom: 0,
    left: '16%',
    right: '16%',
    height: 3,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    backgroundColor: Palette.primary,
  },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl,
  },
  listHeaderWrap: {
    gap: Spacing.sm,
  },
  dateNavigatorCard: {
    backgroundColor: Palette.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navArrowBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowDisabled: {
    opacity: 0.45,
  },
  dateCenterBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCenterText: {
    fontSize: 17,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  dateSubHint: {
    fontSize: 11,
    color: Palette.textMuted,
    fontWeight: '500',
  },
  filterDrawer: {
    backgroundColor: Palette.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  searchBox: {
    minHeight: TouchTargets.minHeight - 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingHorizontal: Spacing.md,
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    fontSize: 14,
    color: Palette.textPrimary,
    paddingVertical: 6,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    backgroundColor: Palette.surface,
  },
  filterChipSelected: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  filterChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  filterChipTextSelected: {
    color: Palette.white,
  },
  syncHeaderCard: {
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: 14,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  syncHeaderTextWrap: {
    gap: 2,
  },
  syncHeaderTitle: {
    ...Typography.label,
    color: Palette.textPrimary,
    fontWeight: '700',
  },
  syncHeaderSub: {
    ...Typography.caption,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
  footerBlock: {
    marginTop: Spacing.sm,
    gap: Spacing.md,
  },
  totalsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  totalBoxGreen: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: '#E5F6EC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#C5EBD3',
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
  },
  totalIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(29, 138, 78, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalRupeeSymbol: {
    fontSize: 19,
    fontWeight: '800',
    color: Palette.success,
  },
  totalTextCol: {
    flex: 1,
    gap: 2,
  },
  totalBoxLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  totalBoxValueDark: {
    fontSize: 18,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  totalBoxValueGreen: {
    fontSize: 17,
    fontWeight: '800',
    color: Palette.success,
  },
  pressed: {
    opacity: 0.78,
  },
});
