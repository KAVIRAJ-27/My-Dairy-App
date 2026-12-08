import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { DEMO_PROFILE } from '@/constants/demoData';
import { computeAnalyticsSummary, computeDashboardSummary } from '@/services/analytics';
import {
  clearAllMilkRecords,
  deleteMilkRecord,
  findDuplicateMilkRecord,
  getAllMilkRecords,
  getFarmerProfile,
  initializeDatabase,
  restoreDemoMilkRecords,
  saveMilkRecord,
  updateFarmerProfile,
  updateSupabaseAccountMetadata,
} from '@/services/database';
import type {
  AnalyticsSummary,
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
  restoreDemoData: () => Promise<void>;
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
  const [records, setRecords] = useState<MilkBillRecord[]>([]);
  const [profile, setProfile] = useState<FarmerProfile>(DEMO_PROFILE);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (showSpinner = true) => {
    if (showSpinner) {
      setIsLoading(true);
    }
    setError(null);
    try {
      await initializeDatabase();
      const loadedProfile = await getFarmerProfile();
      const userId = activeUserIdRef.current ?? loadedProfile.supabaseUserId ?? null;
      activeUserIdRef.current = userId;
      setActiveUserId(userId);
      const loadedRecords = await getAllMilkRecords(userId);
      setRecords(loadedRecords);
      setProfile(loadedProfile);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load local dairy records.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        await initializeDatabase();
        const loadedProfile = await getFarmerProfile();
        const userId = loadedProfile.supabaseUserId ?? null;
        const loadedRecords = await getAllMilkRecords(userId);
        if (!cancelled) {
          activeUserIdRef.current = userId;
          setActiveUserId(userId);
          setRecords(loadedRecords);
          setProfile(loadedProfile);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error ? err.message : 'Unable to load local dairy records.';
          setError(message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveRecord = useCallback(async (input: MilkBillInput) => {
    const userId = activeUserIdRef.current;
    const saved = await saveMilkRecord(input, userId);
    const updated = await getAllMilkRecords(userId);
    setRecords(updated);
    return saved;
  }, []);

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

  const removeRecord = useCallback(async (id: string) => {
    const userId = activeUserIdRef.current;
    await deleteMilkRecord(id, userId);
    const updated = await getAllMilkRecords(userId);
    setRecords(updated);
  }, []);

  const clearRecords = useCallback(async () => {
    const userId = activeUserIdRef.current;
    await clearAllMilkRecords(userId);
    setRecords([]);
  }, []);

  const restoreDemoData = useCallback(async () => {
    await restoreDemoMilkRecords();
    const updated = await getAllMilkRecords(activeUserIdRef.current);
    setRecords(updated);
  }, []);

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
        activeUserIdRef.current = userId;
        setActiveUserId(userId);
        const updated = await updateSupabaseAccountMetadata(userId, email);
        setProfile(updated);
        const scopedRecords = await getAllMilkRecords(userId);
        setRecords(scopedRecords);
      } catch {
        // Non-fatal if local DB has not finished bootstrapping yet.
      }
    },
    []
  );

  const dashboard = useMemo(() => computeDashboardSummary(records), [records]);
  const analytics = useMemo(() => computeAnalyticsSummary(records), [records]);

  const value = useMemo<DairyContextValue>(
    () => ({
      records,
      profile,
      activeUserId,
      dashboard,
      analytics,
      isLoading,
      error,
      refreshData: loadAll,
      saveRecord,
      checkDuplicateRecord,
      removeRecord,
      clearRecords,
      restoreDemoData,
      saveProfile,
      syncSupabaseAccountMetadata,
    }),
    [
      records,
      profile,
      activeUserId,
      dashboard,
      analytics,
      isLoading,
      error,
      loadAll,
      saveRecord,
      checkDuplicateRecord,
      removeRecord,
      clearRecords,
      restoreDemoData,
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
