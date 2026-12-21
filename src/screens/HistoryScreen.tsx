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
import { Palette, Radii, Spacing, TouchTargets, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
import type { HistoryFilter, MilkBillRecord } from '@/types/dairy';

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

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<HistoryFilter>('All');
  const [refreshing, setRefreshing] = useState(false);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((record) => {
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
          record.syncStatus !== 'pending' &&
          record.syncStatus !== 'syncing' &&
          record.syncStatus !== 'failed'
        ) {
          return false;
        }
      }
      if (activeFilter === 'Synced' && record.syncStatus !== 'synced') {
        return false;
      }

      if (!q) return true;
      return (
        record.billNumber.toLowerCase().includes(q) ||
        record.farmerName.toLowerCase().includes(q) ||
        record.societyName.toLowerCase().includes(q) ||
        record.collectionDate.toLowerCase().includes(q) ||
        record.milkType.toLowerCase().includes(q)
      );
    });
  }, [records, searchQuery, activeFilter]);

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

  const hasFiltersActive = activeFilter !== 'All' || searchQuery.trim().length > 0;

  return (
    <ScreenContainer
      header={
        <AppHeader
          title={t.history.headerTitle}
          subtitle={format(t.analytics.recordCount, { count: records.length })}
          rightElement={
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => router.push('/scan-bill')}
                accessibilityRole="button"
                accessibilityLabel={t.home.scanMilkBill}
                style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}>
                <MaterialCommunityIcons
                  name="camera-outline"
                  size={18}
                  color={Palette.white}
                />
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/review-bill', params: { mode: 'new' } })
                }
                accessibilityRole="button"
                accessibilityLabel={t.history.addManualBill}
                style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}>
                <MaterialCommunityIcons name="plus" size={18} color={Palette.white} />
              </Pressable>
              <Pressable
                onPress={() => router.push('/export-records')}
                accessibilityRole="button"
                accessibilityLabel={t.history.downloadCsv}
                style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}>
                <MaterialCommunityIcons
                  name="download-outline"
                  size={18}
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
          <View style={styles.controlsArea}>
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

          <FlatList
            data={filteredRecords}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void handleRefresh()}
                colors={[Palette.primary]}
                tintColor={Palette.primary}
              />
            }
            ListHeaderComponent={
              <View style={styles.listHeaderWrap}>
                {isSignedIn &&
                (dashboard.pendingSyncCount > 0 ||
                  dashboard.failedSyncCount > 0 ||
                  cloudSync.lastError) ? (
                  <View style={styles.syncHeaderCard}>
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
                  actionLabel={t.history.addManualBill}
                  onAction={() =>
                    router.push({ pathname: '/review-bill', params: { mode: 'new' } })
                  }
                />
              ) : (
                <EmptyState
                  icon="filter-remove-outline"
                  title={t.history.noMatchingTitle}
                  message={t.history.noMatchingMessage}
                  actionLabel={
                    hasFiltersActive ? t.history.showAllRecords : t.history.addManualBill
                  }
                  onAction={() => {
                    if (hasFiltersActive) {
                      setSearchQuery('');
                      setActiveFilter('All');
                    } else {
                      router.push({ pathname: '/review-bill', params: { mode: 'new' } });
                    }
                  }}
                />
              )
            }
            ListFooterComponent={
              records.length > 0 ? (
                <View style={styles.footerExportWrap}>
                  <AppButton
                    label={t.history.downloadCsv}
                    icon="download-outline"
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
  addButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: Radii.pill,
  },
  controlsArea: {
    backgroundColor: Palette.surface,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    gap: Spacing.sm,
  },
  searchBox: {
    minHeight: TouchTargets.minHeight,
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
    color: Palette.textPrimary,
    paddingVertical: Spacing.sm,
  },
  filterRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  filterChip: {
    minHeight: 38,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    backgroundColor: Palette.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterChipSelected: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  filterChipText: {
    ...Typography.label,
    color: Palette.textSecondary,
  },
  filterChipTextSelected: {
    color: Palette.white,
  },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl,
  },
  listHeaderWrap: {
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  footerExportWrap: {
    marginTop: Spacing.sm,
  },
  syncHeaderCard: {
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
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
  pressed: {
    opacity: 0.75,
  },
});
