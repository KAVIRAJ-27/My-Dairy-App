import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MilkRecordCard } from '@/components/MilkRecordCard';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateView';
import {
  CardShadow,
  MaxContentWidth,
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
  computeMonthlyHeroSummary,
  computeTodayMetrics,
  formatCurrency,
  formatLiters,
} from '@/services/analytics';
import type { MilkBillRecord } from '@/types/dairy';

function getFarmerFirstName(rawName: string | undefined, fallbackName: string): string {
  const cleaned = (rawName ?? '')
    .replace(/\(Demo Farmer\)/i, '')
    .trim();
  if (!cleaned) {
    return fallbackName;
  }
  return cleaned.split(/\s+/)[0] ?? fallbackName;
}

export default function HomeScreen() {
  const router = useRouter();
  const { isSignedIn, user } = useAuth();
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

  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const todayMetrics = useMemo(() => computeTodayMetrics(records), [records]);
  const monthlySummary = useMemo(
    () => computeMonthlyHeroSummary(records, undefined, t.monthsShort),
    [records, t.monthsShort]
  );

  const recentRecords = useMemo(() => records.slice(0, 2), [records]);
  const farmerFirstName = getFarmerFirstName(
    user?.fullName || profile.farmerName,
    t.home.defaultFarmerName
  );
  const pendingOrFailed = dashboard.pendingSyncCount + dashboard.failedSyncCount;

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

  const handleBellPress = () => {
    if (isSignedIn && pendingOrFailed > 0 && !cloudSync.isSyncing) {
      void syncNow();
      return;
    }
    router.push('/(tabs)/profile');
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.headerBg }]} edges={['top']}>
      <StatusBar style="light" />
      <View style={[styles.outerWrap, { backgroundColor: palette.background }]}>
        <View style={styles.innerWrap}>
          {/* Top Royal Blue to Sky Fade Header matching reference */}
          <View style={[styles.topHeaderShell, { backgroundColor: palette.headerBg }]}>
            <View style={styles.topUtilityBar}>
              <Pressable
                onPress={() => setMenuOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t.home.a11yOpenMenu}
                style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
                <MaterialCommunityIcons name="menu" size={24} color={Palette.white} />
              </Pressable>

              <Pressable
                onPress={handleBellPress}
                accessibilityRole="button"
                accessibilityLabel={t.home.a11yCloudStatus}
                style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
                <MaterialCommunityIcons
                  name={pendingOrFailed > 0 ? 'bell-badge-outline' : 'bell-outline'}
                  size={23}
                  color={Palette.white}
                />
                {pendingOrFailed > 0 ? <View style={styles.bellDot} /> : null}
              </Pressable>
            </View>

            <View style={styles.greetingBand}>
              <Text style={styles.greetingTitle} numberOfLines={1}>
                {format(t.home.greeting, { name: farmerFirstName })}
              </Text>
              <View style={styles.greetingSubRow}>
                <Text style={styles.greetingSubtitle} numberOfLines={1}>
                  {t.home.subtitle}
                </Text>
                {isSignedIn ? (
                  <View style={styles.cloudTag}>
                    <MaterialCommunityIcons
                      name={cloudSync.isSyncing ? 'cloud-sync-outline' : 'cloud-check-outline'}
                      size={12}
                      color={Palette.success}
                    />
                    <Text style={styles.cloudTagText}>
                      {cloudSync.isSyncing
                        ? t.home.syncingShort
                        : pendingOrFailed > 0
                          ? format(t.home.pendingBadge, { count: pendingOrFailed })
                          : t.home.cloudSynced}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {isLoading ? (
            <LoadingState message={t.home.loadingLedger} />
          ) : error ? (
            <View style={styles.paddedWrap}>
              <ErrorState message={error} onRetry={() => void refreshData()} />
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
              {/* Dual Today's Milk & Today's Earnings Cards */}
              <View style={styles.todayRow}>
                <View
                  style={[
                    styles.todayMilkCard,
                    {
                      backgroundColor: palette.successTint,
                      borderColor: palette.successBorder,
                    },
                    CardShadow,
                  ]}>
                  <View style={styles.todayIconCircleGreen}>
                    <MaterialCommunityIcons
                      name="pail-outline"
                      size={24}
                      color={palette.success}
                    />
                  </View>
                  <Text style={[styles.todayLabel, { color: palette.textSecondary }]}>
                    {t.home.todaysMilk}
                  </Text>
                  <Text
                    style={[styles.todayMilkValue, { color: palette.success }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit>
                    {formatLiters(todayMetrics.totalLiters)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.todayEarningsCard,
                    {
                      backgroundColor: palette.primaryTint,
                      borderColor: palette.primaryTintBorder,
                    },
                    CardShadow,
                  ]}>
                  <View style={styles.todayIconCircleBlue}>
                    <Text style={[styles.currencyGlyph, { color: palette.primary }]}>
                      {profile.currencySymbol}
                    </Text>
                  </View>
                  <Text style={[styles.todayLabel, { color: palette.textSecondary }]}>
                    {t.home.todaysEarnings}
                  </Text>
                  <Text
                    style={[styles.todayEarningsValue, { color: palette.primaryDark }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit>
                    {formatCurrency(todayMetrics.totalEarnings, profile.currencySymbol)}
                  </Text>
                </View>
              </View>

              {/* Sync Attention Banner (shown only when real sync action is needed) */}
              {isSignedIn && (pendingOrFailed > 0 || cloudSync.lastError) ? (
                <Pressable
                  onPress={() => void syncNow()}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.syncBanner,
                    dashboard.failedSyncCount > 0 && styles.syncBannerError,
                    pressed && styles.pressed,
                  ]}>
                  <MaterialCommunityIcons
                    name={
                      dashboard.failedSyncCount > 0
                        ? 'cloud-alert-outline'
                        : 'cloud-upload-outline'
                    }
                    size={20}
                    color={
                      dashboard.failedSyncCount > 0 ? Palette.danger : Palette.primary
                    }
                  />
                  <Text style={styles.syncBannerText} numberOfLines={2}>
                    {cloudSync.lastError
                      ? cloudSync.lastError
                      : format(t.home.waitingSyncBanner, { count: pendingOrFailed })}
                  </Text>
                  <Text style={styles.syncActionLink}>
                    {cloudSync.isSyncing ? t.common.syncing : t.common.syncNow}
                  </Text>
                </Pressable>
              ) : null}

              {/* Recent Records */}
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                  {t.home.recentRecords}
                </Text>
                <Pressable
                  onPress={() => router.push('/(tabs)/history')}
                  accessibilityRole="button"
                  hitSlop={8}
                  style={styles.viewAllBtn}>
                  <Text style={[styles.viewAllText, { color: palette.primary }]}>
                    {t.home.viewAll}
                  </Text>
                  <MaterialCommunityIcons
                    name="arrow-right"
                    size={16}
                    color={palette.primary}
                  />
                </Pressable>
              </View>

              {records.length === 0 ? (
                <EmptyState
                  icon="receipt-text-outline"
                  title={t.home.emptyTitle}
                  message={t.home.emptyMessage}
                  actionLabel={t.home.scanMilkBill}
                  onAction={() => router.push('/scan-bill')}
                  secondaryLabel={t.home.addManualBill}
                  onSecondaryAction={() =>
                    router.push({ pathname: '/review-bill', params: { mode: 'new' } })
                  }
                />
              ) : (
                <View style={styles.recentList}>
                  {recentRecords.map((item) => (
                    <MilkRecordCard
                      key={item.id}
                      record={item}
                      currencySymbol={profile.currencySymbol}
                      compact
                      onPress={handleOpenRecord}
                    />
                  ))}
                </View>
              )}

              {/* Primary Scan CTA Button */}
              <View style={styles.ctaGroup}>
                <Pressable
                  onPress={() => router.push('/scan-bill')}
                  accessibilityRole="button"
                  accessibilityLabel={t.home.scanMilkBill}
                  style={({ pressed }) => [
                    styles.scanButton,
                    CardShadow,
                    pressed && styles.pressed,
                  ]}>
                  <MaterialCommunityIcons
                    name="line-scan"
                    size={22}
                    color={Palette.white}
                  />
                  <Text style={styles.scanButtonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                    {t.home.scanMilkBill}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() =>
                    router.push({ pathname: '/review-bill', params: { mode: 'new' } })
                  }
                  accessibilityRole="button"
                  style={styles.manualEntryLink}>
                  <MaterialCommunityIcons
                    name="pencil-plus-outline"
                    size={16}
                    color={Palette.primary}
                  />
                  <Text style={styles.manualEntryLinkText}>
                    {t.home.manualEntryLink}
                  </Text>
                </Pressable>
              </View>

              {/* Monthly Summary Card */}
              <View
                style={[
                  styles.monthlyCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                  CardShadow,
                ]}>
                <View style={styles.monthlyHeader}>
                  <View style={styles.monthlyTitleRow}>
                    <View style={[styles.monthlyIconWrap, { backgroundColor: palette.primaryTint }]}>
                      <MaterialCommunityIcons
                        name="chart-box-outline"
                        size={18}
                        color={palette.primary}
                      />
                    </View>
                    <Text style={[styles.monthlyTitle, { color: palette.textPrimary }]}>
                      {t.home.monthlySummary}
                    </Text>
                    <Text style={[styles.monthlyPeriodTag, { color: palette.textMuted }]}>
                      {monthlySummary.monthLabel}
                    </Text>
                  </View>

                  {monthlySummary.growthPercent !== null ? (
                    <View
                      style={[
                        styles.trendBadge,
                        monthlySummary.growthPercent < 0 && styles.trendBadgeDown,
                      ]}>
                      <MaterialCommunityIcons
                        name={
                          monthlySummary.growthPercent >= 0
                            ? 'arrow-up'
                            : 'arrow-down'
                        }
                        size={13}
                        color={
                          monthlySummary.growthPercent >= 0
                            ? Palette.success
                            : Palette.danger
                        }
                      />
                      <Text
                        style={[
                          styles.trendBadgeText,
                          monthlySummary.growthPercent < 0 && {
                            color: Palette.danger,
                          },
                        ]}>
                        {Math.abs(monthlySummary.growthPercent)}%
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.monthlyMetricsRow}>
                  <View style={styles.monthlyMetricCol}>
                    <Text style={styles.monthlyMetricLabel}>{t.home.totalMilk}</Text>
                    <Text style={styles.monthlyMetricValue}>
                      {formatLiters(monthlySummary.totalLiters)}
                    </Text>
                  </View>

                  <View style={styles.monthlyDivider} />

                  <View style={styles.monthlyMetricCol}>
                    <Text style={styles.monthlyMetricLabel}>{t.home.totalEarnings}</Text>
                    <Text style={styles.monthlyMetricValue}>
                      {formatCurrency(
                        monthlySummary.totalEarnings,
                        profile.currencySymbol
                      )}
                    </Text>
                  </View>
                </View>
              </View>
            </ScrollView>
          )}
        </View>
      </View>

      {/* Quick Action Drawer Modal from top-left Menu button */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}>
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setMenuOpen(false)}>
          <View style={[styles.quickMenuCard, CardShadow]}>
            <Text style={styles.quickMenuTitle}>{t.home.quickActions}</Text>
            <Pressable
              style={styles.quickMenuItem}
              onPress={() => {
                setMenuOpen(false);
                router.push('/scan-bill');
              }}>
              <MaterialCommunityIcons
                name="line-scan"
                size={20}
                color={Palette.primary}
              />
              <Text style={styles.quickMenuLabel}>{t.home.scanMilkBill}</Text>
            </Pressable>
            <Pressable
              style={styles.quickMenuItem}
              onPress={() => {
                setMenuOpen(false);
                router.push({ pathname: '/review-bill', params: { mode: 'new' } });
              }}>
              <MaterialCommunityIcons
                name="pencil-plus-outline"
                size={20}
                color={Palette.primary}
              />
              <Text style={styles.quickMenuLabel}>{t.home.manualBillEntry}</Text>
            </Pressable>
            <Pressable
              style={styles.quickMenuItem}
              onPress={() => {
                setMenuOpen(false);
                router.push('/export-records');
              }}>
              <MaterialCommunityIcons
                name="file-delimited-outline"
                size={20}
                color={Palette.success}
              />
              <Text style={styles.quickMenuLabel}>{t.home.exportRecordsCsv}</Text>
            </Pressable>
            <Pressable
              style={styles.quickMenuItem}
              onPress={() => {
                setMenuOpen(false);
                router.push('/(tabs)/profile');
              }}>
              <MaterialCommunityIcons
                name="cog-outline"
                size={20}
                color={Palette.textSecondary}
              />
              <Text style={styles.quickMenuLabel}>{t.home.profileSettings}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.primary,
  },
  outerWrap: {
    flex: 1,
    backgroundColor: Palette.background,
    alignItems: 'center',
  },
  innerWrap: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  topHeaderShell: {
    backgroundColor: Palette.primary,
    paddingBottom: 18,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  topUtilityBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: 4,
    paddingBottom: 6,
  },
  iconBtn: {
    width: TouchTargets.minHeight,
    height: TouchTargets.minHeight,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 11,
    right: 11,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FDE047',
  },
  greetingBand: {
    paddingHorizontal: Spacing.lg,
    gap: 4,
  },
  greetingTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: Palette.white,
    letterSpacing: -0.3,
  },
  greetingSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  greetingSubtitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  demoTag: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  demoTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.white,
  },
  cloudTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.white,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  cloudTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.primaryDark,
  },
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
  todayRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  todayMilkCard: {
    flex: 1,
    backgroundColor: '#E3F7EB',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#C3EAD3',
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    gap: 6,
  },
  todayEarningsCard: {
    flex: 1,
    backgroundColor: '#E6F1FE',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#C5DDFC',
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    gap: 6,
  },
  todayIconCircleGreen: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(29, 138, 78, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayIconCircleBlue: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(23, 105, 196, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyGlyph: {
    fontSize: 22,
    fontWeight: '800',
    color: Palette.primary,
  },
  todayLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.textSecondary,
    textAlign: 'center',
  },
  todayMilkValue: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: Palette.success,
  },
  todayEarningsValue: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '800',
    color: Palette.primary,
  },
  syncBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.primaryTint,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  syncBannerError: {
    backgroundColor: Palette.dangerTint,
    borderColor: Palette.dangerBorder,
  },
  syncBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  syncActionLink: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.primary,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    ...Typography.sectionTitle,
    fontSize: 18,
    color: Palette.textPrimary,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  viewAllText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.primary,
  },
  recentList: {
    gap: Spacing.sm,
  },
  ctaGroup: {
    gap: Spacing.xs,
    alignItems: 'center',
  },
  scanButton: {
    width: '100%',
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: Palette.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
  },
  scanButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: Palette.white,
    flexShrink: 1,
  },
  manualEntryLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: Spacing.md,
  },
  manualEntryLinkText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.primary,
  },
  monthlyCard: {
    backgroundColor: Palette.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  monthlyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  monthlyTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  monthlyIconWrap: {
    width: 30,
    height: 30,
    borderRadius: Radii.sm,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthlyTitle: {
    ...Typography.sectionTitle,
    fontSize: 16.5,
    color: Palette.textPrimary,
    flexShrink: 1,
  },
  monthlyPeriodTag: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textMuted,
  },
  trendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: Palette.successTint,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  trendBadgeDown: {
    backgroundColor: Palette.dangerTint,
  },
  trendBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.success,
  },
  monthlyMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  monthlyMetricCol: {
    flex: 1,
    gap: 4,
  },
  monthlyDivider: {
    width: 1,
    height: 40,
    backgroundColor: Palette.border,
    marginHorizontal: Spacing.md,
  },
  monthlyMetricLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: Palette.textSecondary,
  },
  monthlyMetricValue: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-start',
    paddingTop: 72,
    paddingHorizontal: Spacing.lg,
  },
  quickMenuCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    width: 240,
    gap: 4,
  },
  quickMenuTitle: {
    ...Typography.caption,
    color: Palette.textMuted,
    fontWeight: '700',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    textTransform: 'uppercase',
  },
  quickMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 11,
    borderRadius: Radii.md,
  },
  quickMenuLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  pressed: {
    opacity: 0.8,
  },
});
