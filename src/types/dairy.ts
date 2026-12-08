export type MilkShift = 'Morning' | 'Evening';

export type MilkType = 'Cow' | 'Buffalo' | 'Mixed';

/**
 * Local persistence and cloud sync readiness state for a milk bill record.
 * Note: Cloud sync to Supabase is scheduled for Phase 4.
 */
export type BillSyncStatus = 'local_only' | 'demo_sample';

export type EntrySource = 'demo' | 'manual_draft' | 'ocr_scan';

export interface MilkBillRecord {
  id: string;
  userId: string | null;
  billNumber: string;
  collectionDate: string; // YYYY-MM-DD
  shift: MilkShift;
  milkType: MilkType;
  societyName: string;
  farmerName: string;
  farmerCode: string;
  quantityLiters: number;
  fatPercent: number;
  snfPercent: number;
  proteinPercent: number | null;
  ratePerLiter: number | null;
  totalAmount: number;
  localImageUri: string | null;
  receiptImagePath: string | null;
  ocrRawText: string | null;
  syncStatus: BillSyncStatus;
  entrySource: EntrySource;
  isDemo: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface MilkBillInput {
  id?: string;
  userId?: string | null;
  billNumber: string;
  collectionDate: string;
  shift: MilkShift;
  milkType: MilkType;
  societyName: string;
  farmerName?: string;
  farmerCode: string;
  quantityLiters: number;
  fatPercent: number;
  snfPercent: number;
  proteinPercent: number | null;
  ratePerLiter: number | null;
  totalAmount: number;
  localImageUri?: string | null;
  receiptImagePath?: string | null;
  ocrRawText?: string | null;
  syncStatus?: BillSyncStatus;
  entrySource?: EntrySource;
  isDemo?: boolean;
  notes?: string;
}

export interface FarmerProfile {
  id: number;
  farmerName: string;
  farmerCode: string;
  societyName: string;
  village: string;
  phone: string;
  preferredMilkType: MilkType;
  currencySymbol: string;
  supabaseUserId: string | null;
  supabaseEmail: string | null;
  isDemoProfile: boolean;
  updatedAt: string;
}

export interface DashboardSummary {
  totalLiters: number;
  totalEarnings: number;
  averageRate: number;
  averageFat: number;
  averageSnf: number;
  totalBills: number;
  localSavedCount: number;
  demoCount: number;
  latestRecord: MilkBillRecord | null;
}

export interface ShiftBreakdown {
  shift: MilkShift;
  billCount: number;
  totalLiters: number;
  totalEarnings: number;
  averageFat: number;
}

export interface MilkTypeBreakdown {
  milkType: MilkType;
  billCount: number;
  totalLiters: number;
  totalEarnings: number;
}

export interface DailyMetricPoint {
  date: string;
  shortLabel: string;
  liters: number;
  earnings: number;
  avgFat: number;
}

export interface AnalyticsSummary {
  totalLiters: number;
  totalEarnings: number;
  averageFat: number;
  averageSnf: number;
  averageProtein: number | null;
  averageRate: number;
  highestPayment: number;
  shiftBreakdown: ShiftBreakdown[];
  milkTypeBreakdown: MilkTypeBreakdown[];
  dailySeries: DailyMetricPoint[];
}

export type HistoryFilter = 'All' | 'Morning' | 'Evening' | 'Scanned' | 'Local';
