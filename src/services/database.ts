import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

import { DEMO_MILK_RECORDS, DEMO_PROFILE } from '@/constants/demoData';
import type {
  BillSyncStatus,
  EntrySource,
  FarmerProfile,
  MilkBillInput,
  MilkBillRecord,
  MilkShift,
  MilkType,
} from '@/types/dairy';

const DB_NAME = 'my_dairy.db';

interface MilkRecordRow {
  id: string;
  bill_number: string;
  collection_date: string;
  shift: string;
  milk_type: string;
  society_name: string;
  farmer_code: string;
  quantity_liters: number;
  fat_percent: number;
  snf_percent: number;
  protein_percent: number | null;
  rate_per_liter: number;
  total_amount: number;
  sync_status: string;
  entry_source: string;
  is_demo: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface FarmerProfileRow {
  id: number;
  farmer_name: string;
  farmer_code: string;
  society_name: string;
  village: string;
  phone: string;
  preferred_milk_type: string;
  currency_symbol: string;
  supabase_user_id?: string | null;
  supabase_email?: string | null;
  is_demo_profile: number;
  updated_at: string;
}

interface TableColumnInfo {
  name: string;
}

interface MetaRow {
  value: string;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

// Web fallback memory store so web preview works without COOP/COEP WASM headers,
// while Android and iOS use real expo-sqlite persistence.
let webRecordsMemory: MilkBillRecord[] = [...DEMO_MILK_RECORDS];
let webProfileMemory: FarmerProfile = { ...DEMO_PROFILE };
let webInitialized = false;

function mapRowToRecord(row: MilkRecordRow): MilkBillRecord {
  return {
    id: row.id,
    billNumber: row.bill_number,
    collectionDate: row.collection_date,
    shift: (row.shift === 'Evening' ? 'Evening' : 'Morning') as MilkShift,
    milkType: (row.milk_type === 'Cow' || row.milk_type === 'Mixed'
      ? row.milk_type
      : 'Buffalo') as MilkType,
    societyName: row.society_name,
    farmerCode: row.farmer_code,
    quantityLiters: row.quantity_liters,
    fatPercent: row.fat_percent,
    snfPercent: row.snf_percent,
    proteinPercent: row.protein_percent,
    ratePerLiter: row.rate_per_liter,
    totalAmount: row.total_amount,
    syncStatus: (row.sync_status === 'local_only'
      ? 'local_only'
      : 'demo_sample') as BillSyncStatus,
    entrySource: (row.entry_source === 'manual_draft'
      ? 'manual_draft'
      : 'demo') as EntrySource,
    isDemo: row.is_demo === 1,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRowToProfile(row: FarmerProfileRow): FarmerProfile {
  return {
    id: row.id,
    farmerName: row.farmer_name,
    farmerCode: row.farmer_code,
    societyName: row.society_name,
    village: row.village,
    phone: row.phone,
    preferredMilkType: (row.preferred_milk_type === 'Cow' || row.preferred_milk_type === 'Mixed'
      ? row.preferred_milk_type
      : 'Buffalo') as MilkType,
    currencySymbol: row.currency_symbol,
    supabaseUserId: row.supabase_user_id ?? null,
    supabaseEmail: row.supabase_email ?? null,
    isDemoProfile: row.is_demo_profile === 1,
    updatedAt: row.updated_at,
  };
}

async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync(DB_NAME);
  }
  return dbPromise;
}

async function insertRecordSql(
  db: SQLite.SQLiteDatabase,
  record: MilkBillRecord
): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO milk_records (
      id, bill_number, collection_date, shift, milk_type, society_name,
      farmer_code, quantity_liters, fat_percent, snf_percent, protein_percent,
      rate_per_liter, total_amount, sync_status, entry_source, is_demo,
      notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    record.id,
    record.billNumber,
    record.collectionDate,
    record.shift,
    record.milkType,
    record.societyName,
    record.farmerCode,
    record.quantityLiters,
    record.fatPercent,
    record.snfPercent,
    record.proteinPercent,
    record.ratePerLiter,
    record.totalAmount,
    record.syncStatus,
    record.entrySource,
    record.isDemo ? 1 : 0,
    record.notes,
    record.createdAt,
    record.updatedAt
  );
}

async function ensureSupabaseColumnsOnProfile(db: SQLite.SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<TableColumnInfo>(
    'PRAGMA table_info(farmer_profile)'
  );
  const existingNames = new Set(columns.map((c) => c.name));

  if (!existingNames.has('supabase_user_id')) {
    await db.execAsync('ALTER TABLE farmer_profile ADD COLUMN supabase_user_id TEXT;');
  }
  if (!existingNames.has('supabase_email')) {
    await db.execAsync('ALTER TABLE farmer_profile ADD COLUMN supabase_email TEXT;');
  }
}

export async function initializeDatabase(): Promise<void> {
  if (Platform.OS === 'web') {
    if (!webInitialized) {
      webRecordsMemory = [...DEMO_MILK_RECORDS];
      webProfileMemory = { ...DEMO_PROFILE };
      webInitialized = true;
    }
    return;
  }

  const db = await getDatabase();

  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS farmer_profile (
      id INTEGER PRIMARY KEY NOT NULL,
      farmer_name TEXT NOT NULL,
      farmer_code TEXT NOT NULL,
      society_name TEXT NOT NULL,
      village TEXT NOT NULL,
      phone TEXT NOT NULL,
      preferred_milk_type TEXT NOT NULL,
      currency_symbol TEXT NOT NULL DEFAULT '₹',
      supabase_user_id TEXT,
      supabase_email TEXT,
      is_demo_profile INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS milk_records (
      id TEXT PRIMARY KEY NOT NULL,
      bill_number TEXT NOT NULL,
      collection_date TEXT NOT NULL,
      shift TEXT NOT NULL,
      milk_type TEXT NOT NULL,
      society_name TEXT NOT NULL,
      farmer_code TEXT NOT NULL,
      quantity_liters REAL NOT NULL,
      fat_percent REAL NOT NULL,
      snf_percent REAL NOT NULL,
      protein_percent REAL,
      rate_per_liter REAL NOT NULL,
      total_amount REAL NOT NULL,
      sync_status TEXT NOT NULL,
      entry_source TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  await ensureSupabaseColumnsOnProfile(db);

  const seededMeta = await db.getFirstAsync<MetaRow>(
    'SELECT value FROM app_meta WHERE key = ?',
    'demo_seeded'
  );

  if (!seededMeta) {
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT OR REPLACE INTO farmer_profile (
          id, farmer_name, farmer_code, society_name, village, phone,
          preferred_milk_type, currency_symbol, supabase_user_id,
          supabase_email, is_demo_profile, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        DEMO_PROFILE.id,
        DEMO_PROFILE.farmerName,
        DEMO_PROFILE.farmerCode,
        DEMO_PROFILE.societyName,
        DEMO_PROFILE.village,
        DEMO_PROFILE.phone,
        DEMO_PROFILE.preferredMilkType,
        DEMO_PROFILE.currencySymbol,
        null,
        null,
        1,
        DEMO_PROFILE.updatedAt
      );

      for (const sample of DEMO_MILK_RECORDS) {
        await insertRecordSql(db, sample);
      }

      await db.runAsync(
        'INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)',
        'demo_seeded',
        '1'
      );
    });
  }
}

export async function getAllMilkRecords(): Promise<MilkBillRecord[]> {
  if (Platform.OS === 'web') {
    return [...webRecordsMemory].sort((a, b) => {
      const dateCmp = b.collectionDate.localeCompare(a.collectionDate);
      if (dateCmp !== 0) return dateCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }

  const db = await getDatabase();
  const rows = await db.getAllAsync<MilkRecordRow>(
    `SELECT * FROM milk_records
     ORDER BY collection_date DESC, created_at DESC`
  );
  return rows.map(mapRowToRecord);
}

export async function getMilkRecordById(id: string): Promise<MilkBillRecord | null> {
  if (Platform.OS === 'web') {
    return webRecordsMemory.find((item) => item.id === id) ?? null;
  }

  const db = await getDatabase();
  const row = await db.getFirstAsync<MilkRecordRow>(
    'SELECT * FROM milk_records WHERE id = ?',
    id
  );
  return row ? mapRowToRecord(row) : null;
}

export async function saveMilkRecord(input: MilkBillInput): Promise<MilkBillRecord> {
  const now = new Date().toISOString();
  const id = input.id ?? `bill-${Date.now()}`;
  const isDemo = input.isDemo ?? false;

  const record: MilkBillRecord = {
    id,
    billNumber: input.billNumber.trim(),
    collectionDate: input.collectionDate.trim(),
    shift: input.shift,
    milkType: input.milkType,
    societyName: input.societyName.trim(),
    farmerCode: input.farmerCode.trim(),
    quantityLiters: Number(input.quantityLiters.toFixed(2)),
    fatPercent: Number(input.fatPercent.toFixed(2)),
    snfPercent: Number(input.snfPercent.toFixed(2)),
    proteinPercent:
      input.proteinPercent !== null ? Number(input.proteinPercent.toFixed(2)) : null,
    ratePerLiter: Number(input.ratePerLiter.toFixed(2)),
    totalAmount: Number(input.totalAmount.toFixed(2)),
    syncStatus: input.syncStatus ?? (isDemo ? 'demo_sample' : 'local_only'),
    entrySource: input.entrySource ?? (isDemo ? 'demo' : 'manual_draft'),
    isDemo,
    notes: (input.notes ?? '').trim(),
    createdAt: now,
    updatedAt: now,
  };

  if (Platform.OS === 'web') {
    const idx = webRecordsMemory.findIndex((item) => item.id === record.id);
    if (idx >= 0) {
      record.createdAt = webRecordsMemory[idx].createdAt;
      webRecordsMemory[idx] = record;
    } else {
      webRecordsMemory.unshift(record);
    }
    return record;
  }

  const db = await getDatabase();
  const existing = await getMilkRecordById(id);
  if (existing) {
    record.createdAt = existing.createdAt;
  }
  await insertRecordSql(db, record);
  return record;
}

export async function deleteMilkRecord(id: string): Promise<void> {
  if (Platform.OS === 'web') {
    webRecordsMemory = webRecordsMemory.filter((item) => item.id !== id);
    return;
  }

  const db = await getDatabase();
  await db.runAsync('DELETE FROM milk_records WHERE id = ?', id);
}

export async function clearAllMilkRecords(): Promise<void> {
  if (Platform.OS === 'web') {
    webRecordsMemory = [];
    return;
  }

  const db = await getDatabase();
  await db.runAsync('DELETE FROM milk_records');
}

export async function restoreDemoMilkRecords(): Promise<void> {
  if (Platform.OS === 'web') {
    webRecordsMemory = [...DEMO_MILK_RECORDS];
    return;
  }

  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    for (const sample of DEMO_MILK_RECORDS) {
      await insertRecordSql(db, sample);
    }
  });
}

export async function getFarmerProfile(): Promise<FarmerProfile> {
  if (Platform.OS === 'web') {
    return { ...webProfileMemory };
  }

  const db = await getDatabase();
  const row = await db.getFirstAsync<FarmerProfileRow>(
    'SELECT * FROM farmer_profile WHERE id = 1'
  );
  if (!row) {
    return { ...DEMO_PROFILE };
  }
  return mapRowToProfile(row);
}

export async function updateFarmerProfile(
  updates: Pick<
    FarmerProfile,
    'farmerName' | 'farmerCode' | 'societyName' | 'village' | 'phone' | 'preferredMilkType'
  >
): Promise<FarmerProfile> {
  const now = new Date().toISOString();

  if (Platform.OS === 'web') {
    webProfileMemory = {
      ...webProfileMemory,
      ...updates,
      isDemoProfile: false,
      updatedAt: now,
    };
    return { ...webProfileMemory };
  }

  const db = await getDatabase();
  await db.runAsync(
    `UPDATE farmer_profile
     SET farmer_name = ?,
         farmer_code = ?,
         society_name = ?,
         village = ?,
         phone = ?,
         preferred_milk_type = ?,
         is_demo_profile = 0,
         updated_at = ?
     WHERE id = 1`,
    updates.farmerName.trim(),
    updates.farmerCode.trim(),
    updates.societyName.trim(),
    updates.village.trim(),
    updates.phone.trim(),
    updates.preferredMilkType,
    now
  );

  return getFarmerProfile();
}

export async function updateSupabaseAccountMetadata(
  userId: string | null,
  email: string | null
): Promise<FarmerProfile> {
  const now = new Date().toISOString();

  if (Platform.OS === 'web') {
    webProfileMemory = {
      ...webProfileMemory,
      supabaseUserId: userId,
      supabaseEmail: email,
      updatedAt: now,
    };
    return { ...webProfileMemory };
  }

  const db = await getDatabase();
  await db.runAsync(
    `UPDATE farmer_profile
     SET supabase_user_id = ?,
         supabase_email = ?,
         updated_at = ?
     WHERE id = 1`,
    userId,
    email,
    now
  );

  return getFarmerProfile();
}
