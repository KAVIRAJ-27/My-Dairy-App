import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { DEMO_PROFILE } from '@/constants/demoData';
import { computeAnalyticsSummary, computeDashboardSummary } from '@/services/analytics';
import {
  clearAllMilkRecords,
  deleteMilkRecord,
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
} from '@/types/dairy';

interface DairyContextValue {
  records: MilkBillRecord[];
  profile: FarmerProfile;
  dashboard: DashboardSummary;
  analytics: AnalyticsSummary;
  isLoading: boolean;
  error: string | null;
  refreshData: () => Promise<void>;
  saveRecord: (input: MilkBillInput) => Promise<MilkBillRecord>;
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
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (showSpinner = true) => {
    if (showSpinner) {
      setIsLoading(true);
    }
    setError(null);
    try {
      await initializeDatabase();
      const [loadedRecords, loadedProfile] = await Promise.all([
        getAllMilkRecords(),
        getFarmerProfile(),
      ]);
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
        const [loadedRecords, loadedProfile] = await Promise.all([
          getAllMilkRecords(),
          getFarmerProfile(),
        ]);
        if (!cancelled) {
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
    const saved = await saveMilkRecord(input);
    const updated = await getAllMilkRecords();
    setRecords(updated);
    return saved;
  }, []);

  const removeRecord = useCallback(async (id: string) => {
    await deleteMilkRecord(id);
    const updated = await getAllMilkRecords();
    setRecords(updated);
  }, []);

  const clearRecords = useCallback(async () => {
    await clearAllMilkRecords();
    setRecords([]);
  }, []);

  const restoreDemoData = useCallback(async () => {
    await restoreDemoMilkRecords();
    const updated = await getAllMilkRecords();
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
        const updated = await updateSupabaseAccountMetadata(userId, email);
        setProfile(updated);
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
      dashboard,
      analytics,
      isLoading,
      error,
      refreshData: loadAll,
      saveRecord,
      removeRecord,
      clearRecords,
      restoreDemoData,
      saveProfile,
      syncSupabaseAccountMetadata,
    }),
    [
      records,
      profile,
      dashboard,
      analytics,
      isLoading,
      error,
      loadAll,
      saveRecord,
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
