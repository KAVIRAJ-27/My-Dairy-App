import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

import { DEMO_MILK_RECORDS, DEMO_PROFILE } from '@/constants/demoData';
import { deleteLocalBillImage } from '@/services/imageStorage';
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
  user_id?: string | null;
  bill_number: string;
  collection_date: string;
  shift: string;
  milk_type: string;
  society_name: string;
  farmer_name?: string;
  farmer_code: string;
  quantity_liters: number;
  fat_percent: number;
  snf_percent: number;
  protein_percent: number | null;
  rate_per_liter: number | null;
  total_amount: number;
  local_image_uri?: string | null;
  receipt_image_path?: string | null;
  ocr_raw_text?: string | null;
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

function mapEntrySource(raw: string): EntrySource {
  if (raw === 'ocr_scan') return 'ocr_scan';
  if (raw === 'manual_draft') return 'manual_draft';
  return 'demo';
}

function mapRowToRecord(row: MilkRecordRow): MilkBillRecord {
  return {
    id: row.id,
    userId: row.user_id ?? null,
    billNumber: row.bill_number,
    collectionDate: row.collection_date,
    shift: (row.shift === 'Evening' ? 'Evening' : 'Morning') as MilkShift,
    milkType: (row.milk_type === 'Cow' || row.milk_type === 'Mixed'
      ? row.milk_type
      : 'Buffalo') as MilkType,
    societyName: row.society_name,
    farmerName: row.farmer_name ?? '',
    farmerCode: row.farmer_code,
    quantityLiters: row.quantity_liters,
    fatPercent: row.fat_percent,
    snfPercent: row.snf_percent,
    proteinPercent: row.protein_percent,
    ratePerLiter: row.rate_per_liter ?? null,
    totalAmount: row.total_amount,
    localImageUri: row.local_image_uri ?? null,
    receiptImagePath: row.receipt_image_path ?? null,
    ocrRawText: row.ocr_raw_text ?? null,
    syncStatus: (row.sync_status === 'local_only'
      ? 'local_only'
      : 'demo_sample') as BillSyncStatus,
    entrySource: mapEntrySource(row.entry_source),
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

function isRecordVisibleToFarmer(
  record: MilkBillRecord,
  activeUserId: string | null
): boolean {
  if (record.userId === null) {
    return true;
  }
  return activeUserId !== null && record.userId === activeUserId;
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
      id, user_id, bill_number, collection_date, shift, milk_type, society_name,
      farmer_name, farmer_code, quantity_liters, fat_percent, snf_percent,
      protein_percent, rate_per_liter, total_amount, local_image_uri,
      receipt_image_path, ocr_raw_text, sync_status, entry_source, is_demo,
      notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    record.id,
    record.userId,
    record.billNumber,
    record.collectionDate,
    record.shift,
    record.milkType,
    record.societyName,
    record.farmerName,
    record.farmerCode,
    record.quantityLiters,
    record.fatPercent,
    record.snfPercent,
    record.proteinPercent,
    record.ratePerLiter,
    record.totalAmount,
    record.localImageUri,
    record.receiptImagePath,
    record.ocrRawText,
    record.syncStatus,
    record.entrySource,
    record.isDemo ? 1 : 0,
    record.notes,
    record.createdAt,
    record.updatedAt
  );
}

async function ensureSchemaMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  const profileCols = await db.getAllAsync<TableColumnInfo>(
    'PRAGMA table_info(farmer_profile)'
  );
  const profileNames = new Set(profileCols.map((c) => c.name));

  if (!profileNames.has('supabase_user_id')) {
    await db.execAsync('ALTER TABLE farmer_profile ADD COLUMN supabase_user_id TEXT;');
  }
  if (!profileNames.has('supabase_email')) {
    await db.execAsync('ALTER TABLE farmer_profile ADD COLUMN supabase_email TEXT;');
  }

  const recordCols = await db.getAllAsync<TableColumnInfo>(
    'PRAGMA table_info(milk_records)'
  );
  const recordNames = new Set(recordCols.map((c) => c.name));

  if (!recordNames.has('user_id')) {
    await db.execAsync('ALTER TABLE milk_records ADD COLUMN user_id TEXT;');
  }
  if (!recordNames.has('farmer_name')) {
    await db.execAsync(
      "ALTER TABLE milk_records ADD COLUMN farmer_name TEXT NOT NULL DEFAULT '';"
    );
  }
  if (!recordNames.has('local_image_uri')) {
    await db.execAsync('ALTER TABLE milk_records ADD COLUMN local_image_uri TEXT;');
  }
  if (!recordNames.has('receipt_image_path')) {
    await db.execAsync('ALTER TABLE milk_records ADD COLUMN receipt_image_path TEXT;');
  }
  if (!recordNames.has('ocr_raw_text')) {
    await db.execAsync('ALTER TABLE milk_records ADD COLUMN ocr_raw_text TEXT;');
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
      user_id TEXT,
      bill_number TEXT NOT NULL,
      collection_date TEXT NOT NULL,
      shift TEXT NOT NULL,
      milk_type TEXT NOT NULL,
      society_name TEXT NOT NULL,
      farmer_name TEXT NOT NULL DEFAULT '',
      farmer_code TEXT NOT NULL,
      quantity_liters REAL NOT NULL,
      fat_percent REAL NOT NULL,
      snf_percent REAL NOT NULL,
      protein_percent REAL,
      rate_per_liter REAL,
      total_amount REAL NOT NULL,
      local_image_uri TEXT,
      receipt_image_path TEXT,
      ocr_raw_text TEXT,
      sync_status TEXT NOT NULL,
      entry_source TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  await ensureSchemaMigrations(db);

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

export async function getAllMilkRecords(
  activeUserId: string | null = null
): Promise<MilkBillRecord[]> {
  if (Platform.OS === 'web') {
    return webRecordsMemory
      .filter((item) => isRecordVisibleToFarmer(item, activeUserId))
      .sort((a, b) => {
        const dateCmp = b.collectionDate.localeCompare(a.collectionDate);
        if (dateCmp !== 0) return dateCmp;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }

  const db = await getDatabase();
  const rows = activeUserId
    ? await db.getAllAsync<MilkRecordRow>(
        `SELECT * FROM milk_records
         WHERE user_id IS NULL OR user_id = ?
         ORDER BY collection_date DESC, created_at DESC`,
        activeUserId
      )
    : await db.getAllAsync<MilkRecordRow>(
        `SELECT * FROM milk_records
         WHERE user_id IS NULL
         ORDER BY collection_date DESC, created_at DESC`
      );
  return rows.map(mapRowToRecord);
}

export async function getMilkRecordById(
  id: string,
  activeUserId: string | null = null
): Promise<MilkBillRecord | null> {
  if (Platform.OS === 'web') {
    const found = webRecordsMemory.find((item) => item.id === id) ?? null;
    if (!found || !isRecordVisibleToFarmer(found, activeUserId)) {
      return null;
    }
    return found;
  }

  const db = await getDatabase();
  const row = await db.getFirstAsync<MilkRecordRow>(
    'SELECT * FROM milk_records WHERE id = ?',
    id
  );
  if (!row) {
    return null;
  }
  const mapped = mapRowToRecord(row);
  if (!isRecordVisibleToFarmer(mapped, activeUserId)) {
    return null;
  }
  return mapped;
}

export async function findDuplicateMilkRecord(params: {
  billNumber: string;
  collectionDate: string;
  shift: MilkShift;
  totalAmount: number;
  excludeId?: string;
  activeUserId?: string | null;
}): Promise<MilkBillRecord | null> {
  const normalizedBill = params.billNumber.trim().toLowerCase();
  const all = await getAllMilkRecords(params.activeUserId ?? null);

  return (
    all.find((item) => {
      if (params.excludeId && item.id === params.excludeId) {
        return false;
      }
      const sameBillNo =
        normalizedBill.length >= 3 &&
        item.billNumber.trim().toLowerCase() === normalizedBill &&
        item.collectionDate === params.collectionDate;
      const sameSlotAmount =
        item.collectionDate === params.collectionDate &&
        item.shift === params.shift &&
        Math.abs(item.totalAmount - params.totalAmount) < 0.01;
      return sameBillNo || sameSlotAmount;
    }) ?? null
  );
}

export async function saveMilkRecord(
  input: MilkBillInput,
  activeUserId: string | null = null
): Promise<MilkBillRecord> {
  const now = new Date().toISOString();
  const id = input.id ?? `bill-${Date.now()}`;
  const isDemo = input.isDemo ?? false;

  const record: MilkBillRecord = {
    id,
    userId: input.userId !== undefined ? input.userId : activeUserId,
    billNumber: input.billNumber.trim(),
    collectionDate: input.collectionDate.trim(),
    shift: input.shift,
    milkType: input.milkType,
    societyName: input.societyName.trim(),
    farmerName: (input.farmerName ?? '').trim(),
    farmerCode: input.farmerCode.trim(),
    quantityLiters: Number(input.quantityLiters.toFixed(2)),
    fatPercent: Number(input.fatPercent.toFixed(2)),
    snfPercent: Number(input.snfPercent.toFixed(2)),
    proteinPercent:
      input.proteinPercent !== null ? Number(input.proteinPercent.toFixed(2)) : null,
    ratePerLiter:
      input.ratePerLiter !== null ? Number(input.ratePerLiter.toFixed(2)) : null,
    totalAmount: Number(input.totalAmount.toFixed(2)),
    localImageUri: input.localImageUri ?? null,
    receiptImagePath: input.receiptImagePath ?? null,
    ocrRawText: input.ocrRawText ?? null,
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
  const existing = await getMilkRecordById(id, activeUserId);
  if (existing) {
    record.createdAt = existing.createdAt;
  }
  await insertRecordSql(db, record);
  return record;
}

export async function deleteMilkRecord(
  id: string,
  activeUserId: string | null = null
): Promise<void> {
  const existing = await getMilkRecordById(id, activeUserId);
  if (!existing) {
    return;
  }

  if (Platform.OS === 'web') {
    webRecordsMemory = webRecordsMemory.filter((item) => item.id !== id);
    return;
  }

  const db = await getDatabase();
  await db.runAsync('DELETE FROM milk_records WHERE id = ?', id);
  if (existing.localImageUri) {
    await deleteLocalBillImage(existing.localImageUri);
  }
}

export async function clearAllMilkRecords(
  activeUserId: string | null = null
): Promise<void> {
  const visible = await getAllMilkRecords(activeUserId);

  if (Platform.OS === 'web') {
    webRecordsMemory = webRecordsMemory.filter(
      (item) => !isRecordVisibleToFarmer(item, activeUserId)
    );
    return;
  }

  const db = await getDatabase();
  if (activeUserId) {
    await db.runAsync(
      'DELETE FROM milk_records WHERE user_id IS NULL OR user_id = ?',
      activeUserId
    );
  } else {
    await db.runAsync('DELETE FROM milk_records WHERE user_id IS NULL');
  }

  for (const item of visible) {
    if (item.localImageUri) {
      await deleteLocalBillImage(item.localImageUri);
    }
  }
}

export async function restoreDemoMilkRecords(): Promise<void> {
  if (Platform.OS === 'web') {
    const existingIds = new Set(webRecordsMemory.map((r) => r.id));
    for (const sample of DEMO_MILK_RECORDS) {
      if (!existingIds.has(sample.id)) {
        webRecordsMemory.push(sample);
      }
    }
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
