import * as Network from 'expo-network';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';

import { DEFAULT_FARMER_PROFILE } from '@/constants/defaults';
import { useLanguage } from '@/context/LanguageContext';
import { computeAnalyticsSummary, computeDashboardSummary } from '@/services/analytics';
import {
  assignUnownedOfflineRecordsToUser,
  clearAllMilkRecords,
  findDuplicateMilkRecord,
  getAllMilkRecords,
  getFarmerProfile,
  getLastAuthenticatedUserId,
  getUnassignedOfflineRecordsCount,
  getUnownedOfflineRequiresClaim,
  initializeDatabase,
  saveMilkRecord,
  setLastAuthenticatedUserId,
  setUnownedOfflineRequiresClaim,
  updateFarmerProfile,
  updateSupabaseAccountMetadata,
} from '@/services/database';
import {
  checkDeviceOnline,
  deleteRecordWithCloudSync,
  runFullCloudSync,
  syncSingleRecordToSupabase,
  type SyncRunResult,
} from '@/services/syncService';
import type {
  AnalyticsSummary,
  CloudSyncSummary,
  DashboardSummary,
  FarmerProfile,
  MilkBillInput,
  MilkBillRecord,
  MilkShift,
} from '@/types/dairy';

interface DairyContextValue {
  records: MilkBillRecord[];
  profile: FarmerProfile;
  activeUserId: string | null;
  unassignedOfflineCount: number;
  cloudSync: CloudSyncSummary;
  dashboard: DashboardSummary;
  analytics: AnalyticsSummary;
  isLoading: boolean;
  error: string | null;
  refreshData: () => Promise<void>;
  saveRecord: (input: MilkBillInput) => Promise<MilkBillRecord>;
  checkDuplicateRecord: (params: {
    billNumber: string;
    collectionDate: string;
    shift: MilkShift;
    totalAmount: number;
    excludeId?: string;
  }) => Promise<MilkBillRecord | null>;
  removeRecord: (id: string) => Promise<void>;
  clearRecords: () => Promise<void>;
  syncNow: () => Promise<SyncRunResult | null>;
  retryRecordSync: (recordId: string) => Promise<{ ok: boolean; error?: string }>;
  claimOfflineRecordsAndSync: () => Promise<void>;
  saveProfile: (
    updates: Pick<
      FarmerProfile,
      'farmerName' | 'farmerCode' | 'societyName' | 'village' | 'phone' | 'preferredMilkType'
    >
  ) => Promise<FarmerProfile>;
  syncSupabaseAccountMetadata: (
    userId: string | null,
    email: string | null
  ) => Promise<void>;
}

const DairyContext = createContext<DairyContextValue | null>(null);

export function DairyProvider({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const loadFailedFallbackRef = useRef(t.errors.dairyLoadFailed);
  useEffect(() => {
    loadFailedFallbackRef.current = t.errors.dairyLoadFailed;
  }, [t.errors.dairyLoadFailed]);

  const [records, setRecords] = useState<MilkBillRecord[]>([]);
  const [profile, setProfile] = useState<FarmerProfile>(DEFAULT_FARMER_PROFILE);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  const [unassignedOfflineCount, setUnassignedOfflineCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [cloudSync, setCloudSync] = useState<CloudSyncSummary>({
    isSyncing: false,
    isOnline: null,
    lastRunAt: null,
    lastMessage: null,
    lastError: null,
  });

  const reloadLocalRecords = useCallback(async (userId: string | null) => {
    const [loadedRecords, unassignedCount] = await Promise.all([
      getAllMilkRecords(userId),
      getUnassignedOfflineRecordsCount(),
    ]);
    setRecords(loadedRecords);
    setUnassignedOfflineCount(unassignedCount);
  }, []);

  const syncNow = useCallback(async (): Promise<SyncRunResult | null> => {
    const userId = activeUserIdRef.current;
    if (!userId) {
      return null;
    }

    setCloudSync((prev) => ({
      ...prev,
      isSyncing: true,
      lastError: null,
    }));

    const result = await runFullCloudSync(userId);
    if (activeUserIdRef.current !== userId) {
      return result;
    }
    await reloadLocalRecords(userId);

    setCloudSync({
      isSyncing: false,
      isOnline: !result.skippedOffline,
      lastRunAt: new Date().toISOString(),
      lastMessage: result.message,
      lastError: result.errorMessage,
      lastOutcome: {
        code: result.outcomeCode,
        pushedCount: result.pushedCount,
        deletedCount: result.deletedCount,
        pulledCount: result.pulledCount,
        failedCount: result.failedCount,
      },
    });

    return result;
  }, [reloadLocalRecords]);

  const loadAll = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) {
        setIsLoading(true);
      }
      setError(null);
      try {
        await initializeDatabase();
        const loadedProfile = await getFarmerProfile();
        const userId =
          activeUserIdRef.current ?? loadedProfile.supabaseUserId ?? null;
        activeUserIdRef.current = userId;
        setActiveUserId(userId);
        setProfile(loadedProfile);
        await reloadLocalRecords(userId);

        if (userId) {
          void syncNow();
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : loadFailedFallbackRef.current;
        setError(message);
      } finally {
        setIsLoading(false);
      }
    },
    [reloadLocalRecords, syncNow]
  );

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        await initializeDatabase();
        const [loadedProfile, online] = await Promise.all([
          getFarmerProfile(),
          checkDeviceOnline(),
        ]);
        const userId = loadedProfile.supabaseUserId ?? null;
        const [loadedRecords, unassignedCount] = await Promise.all([
          getAllMilkRecords(userId),
          getUnassignedOfflineRecordsCount(),
        ]);

        if (!cancelled) {
          activeUserIdRef.current = userId;
          setActiveUserId(userId);
          setProfile(loadedProfile);
          setRecords(loadedRecords);
          setUnassignedOfflineCount(unassignedCount);
          setCloudSync((prev) => ({ ...prev, isOnline: online }));
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error ? err.message : loadFailedFallbackRef.current;
          setError(message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void bootstrap();

    // Auto-retry pending uploads whenever device regains internet connectivity.
    const netSub = Network.addNetworkStateListener((event) => {
      if (cancelled) return;
      const online = Boolean(event.isConnected) && event.isInternetReachable !== false;
      setCloudSync((prev) => ({ ...prev, isOnline: online }));
      if (online && activeUserIdRef.current) {
        void syncNow();
      }
    });

    const appStateSub =
      Platform.OS !== 'web'
        ? AppState.addEventListener('change', (state) => {
            if (state === 'active' && activeUserIdRef.current) {
              void checkDeviceOnline().then((online) => {
                if (!cancelled) {
                  setCloudSync((prev) => ({ ...prev, isOnline: online }));
                  if (online && activeUserIdRef.current) {
                    void syncNow();
                  }
                }
              });
            }
          })
        : null;

    return () => {
      cancelled = true;
      netSub.remove();
      appStateSub?.remove();
    };
  }, [syncNow]);

  const saveRecord = useCallback(
    async (input: MilkBillInput) => {
      const userId = activeUserIdRef.current;

      // Always persist locally first so data is never lost offline or on cloud error.
      const saved = await saveMilkRecord(
        {
          ...input,
          isDemo: false,
          syncStatus: 'pending',
          syncError: null,
        },
        userId
      );
      await reloadLocalRecords(userId);

      // Attempt immediate cloud sync when signed in.
      if (userId) {
        void (async () => {
          setCloudSync((prev) => ({ ...prev, isSyncing: true, lastError: null }));
          const res = await syncSingleRecordToSupabase(saved.id, userId);
          if (activeUserIdRef.current !== userId) {
            return;
          }
          await reloadLocalRecords(userId);
          const online = await checkDeviceOnline();
          if (activeUserIdRef.current !== userId) {
            return;
          }
          setCloudSync({
            isSyncing: false,
            isOnline: online,
            lastRunAt: new Date().toISOString(),
            lastMessage: res.ok
              ? 'Bill synced to Supabase cloud.'
              : res.error ?? 'Saved locally; sync pending.',
            lastError: res.ok ? null : (res.error ?? null),
          });
        })();
      }

      return saved;
    },
    [reloadLocalRecords]
  );

  const retryRecordSync = useCallback(
    async (recordId: string): Promise<{ ok: boolean; error?: string }> => {
      const userId = activeUserIdRef.current;
      if (!userId) {
        return {
          ok: false,
          error: 'Sign in with Google first to sync records to Supabase.',
        };
      }

      setCloudSync((prev) => ({ ...prev, isSyncing: true, lastError: null }));
      const res = await syncSingleRecordToSupabase(recordId, userId);
      if (activeUserIdRef.current !== userId) {
        return res;
      }
      await reloadLocalRecords(userId);
      const online = await checkDeviceOnline();
      if (activeUserIdRef.current !== userId) {
        return res;
      }

      setCloudSync({
        isSyncing: false,
        isOnline: online,
        lastRunAt: new Date().toISOString(),
        lastMessage: res.ok
          ? 'Bill synced to Supabase cloud.'
          : res.error ?? 'Sync failed.',
        lastError: res.ok ? null : (res.error ?? null),
      });

      return res;
    },
    [reloadLocalRecords]
  );

  const claimOfflineRecordsAndSync = useCallback(async () => {
    const userId = activeUserIdRef.current;
    if (!userId) {
      return;
    }
    await assignUnownedOfflineRecordsToUser(userId);
    await setUnownedOfflineRequiresClaim(false);
    await reloadLocalRecords(userId);
    await syncNow();
  }, [reloadLocalRecords, syncNow]);

  const checkDuplicateRecord = useCallback(
    async (params: {
      billNumber: string;
      collectionDate: string;
      shift: MilkShift;
      totalAmount: number;
      excludeId?: string;
    }) => {
      return findDuplicateMilkRecord({
        ...params,
        activeUserId: activeUserIdRef.current,
      });
    },
    []
  );

  const removeRecord = useCallback(
    async (id: string) => {
      const userId = activeUserIdRef.current;
      await deleteRecordWithCloudSync(id, userId);
      await reloadLocalRecords(userId);
    },
    [reloadLocalRecords]
  );

  const clearRecords = useCallback(async () => {
    const userId = activeUserIdRef.current;
    await clearAllMilkRecords(userId);
    await reloadLocalRecords(userId);
  }, [reloadLocalRecords]);

  const saveProfile = useCallback(
    async (
      updates: Pick<
        FarmerProfile,
        'farmerName' | 'farmerCode' | 'societyName' | 'village' | 'phone' | 'preferredMilkType'
      >
    ) => {
      const updated = await updateFarmerProfile(updates);
      setProfile(updated);
      return updated;
    },
    []
  );

  const syncSupabaseAccountMetadata = useCallback(
    async (userId: string | null, email: string | null) => {
      try {
        await initializeDatabase();
        const previousUserId = activeUserIdRef.current;
        activeUserIdRef.current = userId;
        setActiveUserId(userId);

        if (userId) {
          const [lastKnownUserId, requiresExplicitClaim, unassignedCount] =
            await Promise.all([
              getLastAuthenticatedUserId(),
              getUnownedOfflineRequiresClaim(),
              getUnassignedOfflineRecordsCount(),
            ]);

          const isDifferentAccount =
            Boolean(lastKnownUserId) && lastKnownUserId !== userId;

          if (isDifferentAccount && unassignedCount > 0) {
            await setUnownedOfflineRequiresClaim(true);
          } else if (!requiresExplicitClaim && (!lastKnownUserId || lastKnownUserId === userId)) {
            await assignUnownedOfflineRecordsToUser(userId);
          }
          await setLastAuthenticatedUserId(userId);
        }

        const updated = await updateSupabaseAccountMetadata(userId, email);
        setProfile(updated);
        await reloadLocalRecords(userId);

        if (!userId) {
          setCloudSync((prev) => ({
            ...prev,
            isSyncing: false,
            lastMessage: previousUserId ? 'Signed out. Local records remain safe.' : null,
            lastError: null,
          }));
        } else if (previousUserId !== userId || !isLoading) {
          void syncNow();
        }
      } catch {
        // Non-fatal if local DB has not finished bootstrapping yet.
      }
    },
    [isLoading, reloadLocalRecords, syncNow]
  );

  const dashboard = useMemo(() => computeDashboardSummary(records), [records]);
  const analytics = useMemo(() => computeAnalyticsSummary(records), [records]);

  const value = useMemo<DairyContextValue>(
    () => ({
      records,
      profile,
      activeUserId,
      unassignedOfflineCount,
      cloudSync,
      dashboard,
      analytics,
      isLoading,
      error,
      refreshData: loadAll,
      saveRecord,
      checkDuplicateRecord,
      removeRecord,
      clearRecords,
      syncNow,
      retryRecordSync,
      claimOfflineRecordsAndSync,
      saveProfile,
      syncSupabaseAccountMetadata,
    }),
    [
      records,
      profile,
      activeUserId,
      unassignedOfflineCount,
      cloudSync,
      dashboard,
      analytics,
      isLoading,
      error,
      loadAll,
      saveRecord,
      checkDuplicateRecord,
      removeRecord,
      clearRecords,
      syncNow,
      retryRecordSync,
      claimOfflineRecordsAndSync,
      saveProfile,
      syncSupabaseAccountMetadata,
    ]
  );

  return <DairyContext.Provider value={value}>{children}</DairyContext.Provider>;
}

export function useDairy(): DairyContextValue {
  const ctx = useContext(DairyContext);
  if (!ctx) {
    throw new Error('useDairy must be used within a DairyProvider');
  }
  return ctx;
}
