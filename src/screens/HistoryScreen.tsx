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
import { DemoBanner } from '@/components/DemoBanner';
import { MilkRecordCard } from '@/components/MilkRecordCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateView';
import { Palette, Radii, Spacing, TouchTargets, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDairy } from '@/context/DairyContext';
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
  const {
    records,
    profile,
    dashboard,
    cloudSync,
    isLoading,
    error,
    refreshData,
    restoreDemoData,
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
          title="Milk History"
          subtitle={`${records.length} bill record(s) on phone`}
          rightElement={
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => router.push('/scan-bill')}
                accessibilityRole="button"
                accessibilityLabel="Scan new milk bill"
                style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}>
                <MaterialCommunityIcons name="camera-outline" size={18} color={Palette.white} />
                <Text style={styles.addButtonText}>Scan</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/review-bill', params: { mode: 'new' } })
                }
                accessibilityRole="button"
                accessibilityLabel="Add new milk bill manually"
                style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}>
                <MaterialCommunityIcons name="plus" size={18} color={Palette.white} />
                <Text style={styles.addButtonText}>Add</Text>
              </Pressable>
            </View>
          }
        />
      }>
      {isLoading ? (
        <LoadingState message="Loading milk history..." />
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
                placeholder="Search bill no, date, or milk type"
                placeholderTextColor={Palette.textMuted}
                style={styles.searchInput}
                returnKeyType="search"
              />
              {searchQuery.length > 0 ? (
                <Pressable
                  onPress={() => setSearchQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search">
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
                      {filter}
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
                          ? `${dashboard.failedSyncCount} bill(s) failed to sync`
                          : `${dashboard.pendingSyncCount} bill(s) waiting to sync`}
                      </Text>
                      <Text style={styles.syncHeaderSub}>
                        {cloudSync.lastError ??
                          (cloudSync.isOnline === false
                            ? 'Device is offline. Will retry automatically when online.'
                            : 'Tap below to upload pending bills and receipt photos.')}
                      </Text>
                    </View>
                    <AppButton
                      label={
                        cloudSync.isSyncing
                          ? 'Syncing...'
                          : dashboard.failedSyncCount > 0
                            ? 'Retry Failed Sync'
                            : 'Sync Now'
                      }
                      icon="cloud-sync-outline"
                      variant={dashboard.failedSyncCount > 0 ? 'primary' : 'success'}
                      loading={cloudSync.isSyncing}
                      onPress={() => void syncNow()}
                    />
                  </View>
                ) : null}

                {records.some((r) => r.isDemo) && filteredRecords.length > 0 ? (
                  <DemoBanner
                    title="Demo & Local Records"
                    message="Tap any bill card to review or edit details. Demo samples are labeled DEMO."
                  />
                ) : null}
              </View>
            }
            ListEmptyComponent={
              records.length === 0 ? (
                <EmptyState
                  icon="history"
                  title="No Milk History Yet"
                  message="Start by adding a manual bill entry or restore the sample demo bills to inspect your history."
                  actionLabel="Add Manual Bill"
                  onAction={() =>
                    router.push({ pathname: '/review-bill', params: { mode: 'new' } })
                  }
                  secondaryLabel="Restore Demo Data"
                  onSecondaryAction={() => void restoreDemoData()}
                />
              ) : (
                <EmptyState
                  icon="filter-remove-outline"
                  title="No Matching Bills"
                  message="No milk records matched your current search or filter."
                  actionLabel={hasFiltersActive ? 'Clear Filters' : 'Add Manual Bill'}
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  addButtonText: {
    ...Typography.label,
    color: Palette.white,
    fontWeight: '700',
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
