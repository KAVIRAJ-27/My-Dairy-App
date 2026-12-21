import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { MilkRecordCard } from '@/components/MilkRecordCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateView';
import { SummaryCard } from '@/components/SummaryCard';
import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
import { formatCurrency, formatLiters, formatPercent } from '@/services/analytics';
import type { MilkBillRecord } from '@/types/dairy';

export default function HomeScreen() {
  const router = useRouter();
  const { isSignedIn, user } = useAuth();
  const { t, format } = useLanguage();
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

  const recentRecords = records.slice(0, 3);
  const subtitleText = [profile.societyName, profile.farmerCode]
    .filter((part) => part.trim().length > 0)
    .join(' • ');

  return (
    <ScreenContainer
      header={
        <AppHeader
          title={t.welcome.appName}
          subtitle={subtitleText || t.home.subtitle}
          rightElement={
            <Pressable
              onPress={() => router.push('/(tabs)/profile')}
              accessibilityRole="button"
              accessibilityLabel={t.home.a11yCloudStatus}
              style={({ pressed }) => [styles.headerBadge, pressed && styles.pressed]}>
              <MaterialCommunityIcons
                name={isSignedIn ? 'cloud-check-outline' : 'account-circle-outline'}
                size={18}
                color={Palette.white}
              />
              <Text style={styles.headerBadgeText}>
                {isSignedIn ? t.home.cloudSynced : t.common.offline}
              </Text>
            </Pressable>
          }
        />
      }>
      {isLoading ? (
        <LoadingState message={t.home.loadingLedger} />
      ) : error ? (
        <View style={styles.paddedContainer}>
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
          <View style={[styles.scanActionCard, CardShadow]}>
            <View style={styles.scanCardTop}>
              <View style={styles.scanIconWrap}>
                <MaterialCommunityIcons
                  name="camera-document"
                  size={28}
                  color={Palette.white}
                />
              </View>
              <View style={styles.scanTextWrap}>
                <Text style={styles.scanTitle}>{t.home.scanMilkBill}</Text>
                <Text style={styles.scanSubtitle}>{t.home.emptyMessage}</Text>
              </View>
            </View>
            <View style={styles.scanButtonsRow}>
              <AppButton
                label={t.home.scanMilkBill}
                icon="camera-outline"
                onPress={() => router.push('/scan-bill')}
                style={styles.flexButton}
              />
              <AppButton
                label={t.home.manualBillEntry}
                icon="pencil-plus-outline"
                variant="secondary"
                onPress={() =>
                  router.push({ pathname: '/review-bill', params: { mode: 'new' } })
                }
                style={styles.flexButton}
              />
            </View>
          </View>

          {records.length === 0 ? (
            <EmptyState
              icon="receipt-text-outline"
              title={t.home.emptyTitle}
              message={t.home.emptyMessage}
              actionLabel={t.home.addManualBill}
              onAction={() =>
                router.push({ pathname: '/review-bill', params: { mode: 'new' } })
              }
            />
          ) : (
            <>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{t.home.monthlySummary}</Text>
                <Text style={styles.sectionMeta}>
                  {format(t.analytics.recordCount, { count: dashboard.totalBills })}
                </Text>
              </View>

              <View style={styles.gridRow}>
                <SummaryCard
                  title={t.home.totalEarnings}
                  value={formatCurrency(dashboard.totalEarnings, profile.currencySymbol)}
                  subtitle={format(t.analytics.recordCount, {
                    count: dashboard.totalBills,
                  })}
                  icon="cash-multiple"
                  tone="green"
                  style={styles.gridCard}
                />
                <SummaryCard
                  title={t.home.totalMilk}
                  value={formatLiters(dashboard.totalLiters)}
                  subtitle={format(t.analytics.recordCount, {
                    count: dashboard.totalBills,
                  })}
                  icon="cup-water"
                  tone="blue"
                  style={styles.gridCard}
                />
              </View>

              <View style={styles.gridRow}>
                <SummaryCard
                  title={t.analytics.avgRatePerL}
                  value={`${formatCurrency(dashboard.averageRate, profile.currencySymbol)}/L`}
                  subtitle={t.review.rate}
                  icon="scale-balance"
                  tone="blue"
                  style={styles.gridCard}
                />
                <SummaryCard
                  title={`${t.analytics.avgFat} / ${t.analytics.avgSnf}`}
                  value={`${formatPercent(dashboard.averageFat)} / ${formatPercent(dashboard.averageSnf)}`}
                  subtitle={t.home.subtitle}
                  icon="water-percent"
                  tone="neutral"
                  style={styles.gridCard}
                />
              </View>

              <View
                style={[
                  styles.syncStatusCard,
                  isSignedIn &&
                    dashboard.failedSyncCount === 0 &&
                    styles.syncAuthorizedCard,
                  dashboard.failedSyncCount > 0 && styles.syncFailedCard,
                ]}>
                <Pressable
                  onPress={() => router.push('/(tabs)/profile')}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.syncStatusLeft,
                    pressed && styles.pressed,
                  ]}>
                  <MaterialCommunityIcons
                    name={
                      dashboard.failedSyncCount > 0
                        ? 'cloud-alert-outline'
                        : isSignedIn
                          ? 'cloud-check-outline'
                          : 'cloud-off-outline'
                    }
                    size={22}
                    color={
                      dashboard.failedSyncCount > 0
                        ? Palette.danger
                        : isSignedIn
                          ? Palette.success
                          : Palette.primary
                    }
                  />
                  <View style={styles.syncTextBlock}>
                    <Text style={styles.syncTitle}>
                      {isSignedIn && user
                        ? cloudSync.isSyncing
                          ? t.auth.syncingSupabase
                          : dashboard.failedSyncCount > 0
                            ? format(t.history.failedSyncBills, {
                                count: dashboard.failedSyncCount,
                              })
                            : dashboard.pendingSyncCount > 0
                              ? format(t.history.pendingSyncBills, {
                                  count: dashboard.pendingSyncCount,
                                })
                              : `${t.home.cloudSynced} • ${user.email}`
                        : t.profile.notSignedIn}
                    </Text>
                    <Text style={styles.syncSubtitle}>
                      {isSignedIn
                        ? cloudSync.lastError
                          ? cloudSync.lastError
                          : `${format(t.auth.countSynced, {
                              count: dashboard.syncedCount,
                            })} • ${format(t.auth.countPending, {
                              count: dashboard.pendingSyncCount,
                            })}${cloudSync.isOnline === false ? ` • ${t.common.offline}` : ''}`
                        : t.profile.signInToBackup}
                    </Text>
                  </View>
                  <MaterialCommunityIcons
                    name="chevron-right"
                    size={20}
                    color={Palette.textMuted}
                  />
                </Pressable>

                {isSignedIn &&
                (dashboard.pendingSyncCount > 0 || dashboard.failedSyncCount > 0) ? (
                  <View style={styles.syncActionWrap}>
                    <AppButton
                      label={
                        cloudSync.isSyncing
                          ? t.common.syncing
                          : dashboard.failedSyncCount > 0
                            ? t.auth.retryFailedSyncs
                            : format(t.auth.syncPendingBills, {
                                count: dashboard.pendingSyncCount,
                              })
                      }
                      icon="cloud-sync-outline"
                      variant={dashboard.failedSyncCount > 0 ? 'primary' : 'success'}
                      loading={cloudSync.isSyncing}
                      onPress={() => void syncNow()}
                    />
                  </View>
                ) : null}
              </View>

              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{t.home.recentRecords}</Text>
                <Pressable
                  onPress={() => router.push('/(tabs)/history')}
                  accessibilityRole="button"
                  style={({ pressed }) => pressed && styles.pressed}>
                  <Text style={styles.viewAllLink}>{t.home.viewAll}</Text>
                </Pressable>
              </View>

              <View style={styles.recordsList}>
                {recentRecords.map((record) => (
                  <MilkRecordCard
                    key={record.id}
                    record={record}
                    currencySymbol={profile.currencySymbol}
                    onPress={handleOpenRecord}
                  />
                ))}
              </View>
            </>
          )}
        </ScrollView>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  paddedContainer: {
    flex: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxxl,
  },
  headerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  headerBadgeText: {
    ...Typography.caption,
    color: Palette.white,
    fontWeight: '700',
  },
  scanActionCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  scanCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  scanIconWrap: {
    width: 52,
    height: 52,
    borderRadius: Radii.md,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanTextWrap: {
    flex: 1,
    gap: 2,
  },
  scanTitle: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
  },
  scanSubtitle: {
    ...Typography.caption,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
  scanButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  flexButton: {
    flexGrow: 1,
    minWidth: 140,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.xs,
  },
  sectionTitle: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
  },
  sectionMeta: {
    ...Typography.label,
    color: Palette.textMuted,
  },
  viewAllLink: {
    ...Typography.label,
    color: Palette.primary,
    fontWeight: '700',
  },
  gridRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  gridCard: {
    flex: 1,
  },
  syncStatusCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  syncAuthorizedCard: {
    backgroundColor: Palette.successTint,
    borderColor: Palette.successBorder,
  },
  syncFailedCard: {
    backgroundColor: Palette.dangerTint,
    borderColor: Palette.dangerBorder,
  },
  syncActionWrap: {
    marginTop: Spacing.xs,
  },
  syncStatusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  syncTextBlock: {
    flex: 1,
    gap: 2,
  },
  syncTitle: {
    ...Typography.label,
    color: Palette.textPrimary,
  },
  syncSubtitle: {
    ...Typography.caption,
    color: Palette.textSecondary,
  },
  recordsList: {
    gap: Spacing.md,
  },
  pressed: {
    opacity: 0.75,
  },
});
