import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import { DEFAULT_FARMER_PROFILE } from '@/constants/defaults';
import { deleteLocalBillImage } from '@/services/imageStorage';
import {
  openDatabaseHandle,
  type SqliteDatabaseHandle,
} from '@/services/sqliteClient';
import type {
  BillSyncStatus,
  EntrySource,
  FarmerProfile,
  MilkBillInput,
  MilkBillRecord,
  MilkShift,
  MilkType,
  PendingDeletionRecord,
} from '@/types/dairy';

const DB_NAME = 'my_dairy.db';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function generateUuidV4(): string {
  return Crypto.randomUUID();
}

export function isValidUuid(value: string | null | undefined): boolean {
  return Boolean(value && UUID_REGEX.test(value.trim()));
}

interface MilkRecordRow {
  id: string;
  cloud_id?: string | null;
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
  sync_error?: string | null;
  last_synced_at?: string | null;
  entry_source: string;
  is_demo: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface PendingDeletionRow {
  id: string;
  cloud_id: string;
  user_id: string;
  receipt_image_path: string | null;
  created_at: string;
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

let dbPromise: Promise<SqliteDatabaseHandle> | null = null;

// Web fallback memory store so web preview works without COOP/COEP WASM headers,
// while Android and iOS use real expo-sqlite persistence.
let webRecordsMemory: MilkBillRecord[] = [];
let webPendingDeletionsMemory: PendingDeletionRecord[] = [];
let webProfileMemory: FarmerProfile = { ...DEFAULT_FARMER_PROFILE };
let webLastAuthUserId: string | null = null;
let webUnownedRequiresExplicitClaim = false;
let webInitialized = false;

function mapEntrySource(raw: string): EntrySource {
  if (raw === 'ocr_scan') return 'ocr_scan';
  return 'manual_draft';
}

function mapSyncStatus(raw: string): BillSyncStatus {
  if (raw === 'syncing') return 'syncing';
  if (raw === 'synced') return 'synced';
  if (raw === 'failed') return 'failed';
  return 'pending';
}

function mapRowToRecord(row: MilkRecordRow): MilkBillRecord {
  const isDemo = row.is_demo === 1;
  const resolvedCloudId = isValidUuid(row.cloud_id)
    ? row.cloud_id!
    : isValidUuid(row.id)
      ? row.id
      : null;

  return {
    id: row.id,
    cloudId: resolvedCloudId,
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
    syncStatus: mapSyncStatus(row.sync_status),
    syncError: row.sync_error ?? null,
    lastSyncedAt: row.last_synced_at ?? null,
    entrySource: mapEntrySource(row.entry_source),
    isDemo,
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
  activeUserId: string | null,
  hideUnownedWhenSignedIn = false
): boolean {
  if (record.isDemo) {
    return false;
  }
  if (record.userId === null) {
    return activeUserId === null || !hideUnownedWhenSignedIn;
  }
  return activeUserId !== null && record.userId === activeUserId;
}

async function getDatabase(): Promise<SqliteDatabaseHandle> {
  if (!dbPromise) {
    dbPromise = openDatabaseHandle(DB_NAME);
  }
  return dbPromise;
}

async function insertRecordSql(
  db: SqliteDatabaseHandle,
  record: MilkBillRecord
): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO milk_records (
      id, cloud_id, user_id, bill_number, collection_date, shift, milk_type, society_name,
      farmer_name, farmer_code, quantity_liters, fat_percent, snf_percent,
      protein_percent, rate_per_liter, total_amount, local_image_uri,
      receipt_image_path, ocr_raw_text, sync_status, sync_error, last_synced_at,
      entry_source, is_demo, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    record.id,
    record.cloudId,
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
    record.syncError,
    record.lastSyncedAt,
    record.entrySource,
    record.isDemo ? 1 : 0,
    record.notes,
    record.createdAt,
    record.updatedAt
  );
}

async function ensureSchemaMigrations(db: SqliteDatabaseHandle): Promise<void> {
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

  if (!recordNames.has('cloud_id')) {
    await db.execAsync('ALTER TABLE milk_records ADD COLUMN cloud_id TEXT;');
  }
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
  if (!recordNames.has('sync_error')) {
    await db.execAsync('ALTER TABLE milk_records ADD COLUMN sync_error TEXT;');
  }
  if (!recordNames.has('last_synced_at')) {
    await db.execAsync('ALTER TABLE milk_records ADD COLUMN last_synced_at TEXT;');
  }

  // Migrate legacy local_only status rows to pending and recover interrupted syncing rows.
  await db.execAsync(`
    UPDATE milk_records
    SET sync_status = 'pending'
    WHERE is_demo = 0 AND sync_status IN ('local_only', 'syncing');
  `);

  // Ensure every non-demo local record has a valid UUID cloud_id for Supabase upserts.
  const rowsMissingCloudId = await db.getAllAsync<{ id: string }>(
    "SELECT id FROM milk_records WHERE is_demo = 0 AND (cloud_id IS NULL OR cloud_id = '')"
  );
  for (const row of rowsMissingCloudId) {
    const cloudUuid = isValidUuid(row.id) ? row.id : generateUuidV4();
    await db.runAsync(
      'UPDATE milk_records SET cloud_id = ? WHERE id = ?',
      cloudUuid,
      row.id
    );
  }

  // Performance indexes for chronological history, cloud_id lookup, and sync queue scans.
  await db.execAsync(`
    CREATE INDEX IF NOT EXISTS idx_milk_records_local_user_date
      ON milk_records (user_id, collection_date DESC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_milk_records_local_cloud_id
      ON milk_records (cloud_id);
    CREATE INDEX IF NOT EXISTS idx_milk_records_local_sync_queue
      ON milk_records (user_id, sync_status);
    CREATE INDEX IF NOT EXISTS idx_pending_deletions_user
      ON pending_deletions (user_id, created_at ASC);
  `);
}

export async function initializeDatabase(): Promise<void> {
  if (Platform.OS === 'web') {
    if (!webInitialized) {
      webRecordsMemory = [];
      webProfileMemory = { ...DEFAULT_FARMER_PROFILE };
      webPendingDeletionsMemory = [];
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
      is_demo_profile INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS milk_records (
      id TEXT PRIMARY KEY NOT NULL,
      cloud_id TEXT,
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
      sync_error TEXT,
      last_synced_at TEXT,
      entry_source TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pending_deletions (
      id TEXT PRIMARY KEY NOT NULL,
      cloud_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      receipt_image_path TEXT,
      created_at TEXT NOT NULL
    );
  `);

  await ensureSchemaMigrations(db);

  // Remove any legacy seeded demo records or demo profile while preserving real farmer records.
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM milk_records WHERE is_demo = 1');

    const profileRow = await db.getFirstAsync<FarmerProfileRow>(
      'SELECT * FROM farmer_profile WHERE id = 1'
    );

    if (!profileRow) {
      await db.runAsync(
        `INSERT INTO farmer_profile (
          id, farmer_name, farmer_code, society_name, village, phone,
          preferred_milk_type, currency_symbol, supabase_user_id,
          supabase_email, is_demo_profile, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        DEFAULT_FARMER_PROFILE.id,
        DEFAULT_FARMER_PROFILE.farmerName,
        DEFAULT_FARMER_PROFILE.farmerCode,
        DEFAULT_FARMER_PROFILE.societyName,
        DEFAULT_FARMER_PROFILE.village,
        DEFAULT_FARMER_PROFILE.phone,
        DEFAULT_FARMER_PROFILE.preferredMilkType,
        DEFAULT_FARMER_PROFILE.currencySymbol,
        null,
        null,
        0,
        new Date().toISOString()
      );
    } else if (profileRow.is_demo_profile === 1) {
      await db.runAsync(
        `UPDATE farmer_profile
         SET farmer_name = '',
             farmer_code = '',
             society_name = '',
             village = '',
             phone = '',
             is_demo_profile = 0
         WHERE id = 1 AND is_demo_profile = 1`
      );
    }
  });
}

export async function getAllMilkRecords(
  activeUserId: string | null = null
): Promise<MilkBillRecord[]> {
  if (Platform.OS === 'web') {
    const hideUnowned = activeUserId !== null && webUnownedRequiresExplicitClaim;
    return webRecordsMemory
      .filter((item) => isRecordVisibleToFarmer(item, activeUserId, hideUnowned))
      .sort((a, b) => {
        const dateCmp = b.collectionDate.localeCompare(a.collectionDate);
        if (dateCmp !== 0) return dateCmp;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }

  const db = await getDatabase();
  const hideUnowned =
    activeUserId !== null && (await getUnownedOfflineRequiresClaim());
  const rows = activeUserId
    ? hideUnowned
      ? await db.getAllAsync<MilkRecordRow>(
          `SELECT * FROM milk_records
           WHERE is_demo = 0 AND user_id = ?
           ORDER BY collection_date DESC, created_at DESC`,
          activeUserId
        )
      : await db.getAllAsync<MilkRecordRow>(
          `SELECT * FROM milk_records
           WHERE is_demo = 0 AND (user_id IS NULL OR user_id = ?)
           ORDER BY collection_date DESC, created_at DESC`,
          activeUserId
        )
    : await db.getAllAsync<MilkRecordRow>(
        `SELECT * FROM milk_records
         WHERE is_demo = 0 AND user_id IS NULL
         ORDER BY collection_date DESC, created_at DESC`
      );
  return rows.map(mapRowToRecord);
}

/**
 * Paginated query helper for large milk histories without loading all rows into RAM.
 */
export async function getMilkRecordsPage(
  activeUserId: string | null,
  limit = 50,
  offset = 0
): Promise<MilkBillRecord[]> {
  const safeLimit = Math.max(1, Math.min(limit, 500));
  const safeOffset = Math.max(0, offset);

  if (Platform.OS === 'web') {
    const all = await getAllMilkRecords(activeUserId);
    return all.slice(safeOffset, safeOffset + safeLimit);
  }

  const db = await getDatabase();
  const hideUnowned =
    activeUserId !== null && (await getUnownedOfflineRequiresClaim());
  const rows = activeUserId
    ? hideUnowned
      ? await db.getAllAsync<MilkRecordRow>(
          `SELECT * FROM milk_records
           WHERE is_demo = 0 AND user_id = ?
           ORDER BY collection_date DESC, created_at DESC
           LIMIT ? OFFSET ?`,
          activeUserId,
          safeLimit,
          safeOffset
        )
      : await db.getAllAsync<MilkRecordRow>(
          `SELECT * FROM milk_records
           WHERE is_demo = 0 AND (user_id IS NULL OR user_id = ?)
           ORDER BY collection_date DESC, created_at DESC
           LIMIT ? OFFSET ?`,
          activeUserId,
          safeLimit,
          safeOffset
        )
    : await db.getAllAsync<MilkRecordRow>(
        `SELECT * FROM milk_records
         WHERE is_demo = 0 AND user_id IS NULL
         ORDER BY collection_date DESC, created_at DESC
         LIMIT ? OFFSET ?`,
        safeLimit,
        safeOffset
      );
  return rows.map(mapRowToRecord);
}

export async function getMilkRecordById(
  id: string,
  activeUserId: string | null = null
): Promise<MilkBillRecord | null> {
  if (Platform.OS === 'web') {
    const hideUnowned = activeUserId !== null && webUnownedRequiresExplicitClaim;
    const found = webRecordsMemory.find((item) => item.id === id) ?? null;
    if (!found || !isRecordVisibleToFarmer(found, activeUserId, hideUnowned)) {
      return null;
    }
    return found;
  }

  const db = await getDatabase();
  const hideUnowned =
    activeUserId !== null && (await getUnownedOfflineRequiresClaim());
  const row = await db.getFirstAsync<MilkRecordRow>(
    'SELECT * FROM milk_records WHERE id = ?',
    id
  );
  if (!row) {
    return null;
  }
  const mapped = mapRowToRecord(row);
  if (!isRecordVisibleToFarmer(mapped, activeUserId, hideUnowned)) {
    return null;
  }
  return mapped;
}

export async function getMilkRecordByCloudId(
  cloudId: string,
  userId: string
): Promise<MilkBillRecord | null> {
  if (Platform.OS === 'web') {
    return (
      webRecordsMemory.find(
        (item) =>
          (item.cloudId === cloudId || item.id === cloudId) &&
          item.userId === userId
      ) ?? null
    );
  }

  const db = await getDatabase();
  const row = await db.getFirstAsync<MilkRecordRow>(
    `SELECT * FROM milk_records
     WHERE (cloud_id = ? OR id = ?) AND user_id = ?`,
    cloudId,
    cloudId,
    userId
  );
  return row ? mapRowToRecord(row) : null;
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
  const isDemo = false;
  const id = input.id ?? generateUuidV4();
  const cloudId = isValidUuid(input.cloudId)
    ? input.cloudId!
    : isValidUuid(id)
      ? id
      : generateUuidV4();

  const record: MilkBillRecord = {
    id,
    cloudId,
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
    syncStatus: input.syncStatus ?? 'pending',
    syncError: input.syncError ?? null,
    lastSyncedAt: input.lastSyncedAt ?? null,
    entrySource: input.entrySource === 'ocr_scan' ? 'ocr_scan' : 'manual_draft',
    isDemo,
    notes: (input.notes ?? '').trim(),
    createdAt: input.createdAt ?? now,
    updatedAt: input.updatedAt ?? now,
  };

  if (Platform.OS === 'web') {
    const idx = webRecordsMemory.findIndex((item) => item.id === record.id);
    if (idx >= 0) {
      const existing = webRecordsMemory[idx];
      if (existing.userId !== null && existing.userId !== record.userId) {
        throw new Error(
          'Security check failed: cannot overwrite another farmer account record.'
        );
      }
      record.createdAt = input.createdAt ?? existing.createdAt;
      webRecordsMemory[idx] = record;
    } else {
      webRecordsMemory.unshift(record);
    }
    return record;
  }

  const db = await getDatabase();
  const rawExisting = await db.getFirstAsync<Pick<MilkRecordRow, 'user_id' | 'created_at' | 'cloud_id'>>(
    'SELECT user_id, created_at, cloud_id FROM milk_records WHERE id = ?',
    id
  );
  if (rawExisting) {
    if (rawExisting.user_id !== null && rawExisting.user_id !== record.userId) {
      throw new Error(
        'Security check failed: cannot overwrite another farmer account record.'
      );
    }
    record.createdAt = input.createdAt ?? rawExisting.created_at;
    if (!record.cloudId && rawExisting.cloud_id) {
      record.cloudId = rawExisting.cloud_id;
    }
  }
  await insertRecordSql(db, record);
  return record;
}

export async function updateRecordSyncState(
  id: string,
  updates: {
    syncStatus: BillSyncStatus;
    syncError?: string | null;
    lastSyncedAt?: string | null;
    updatedAt?: string;
    receiptImagePath?: string | null;
    cloudId?: string | null;
    userId?: string | null;
  }
): Promise<void> {
  if (Platform.OS === 'web') {
    const idx = webRecordsMemory.findIndex((item) => item.id === id);
    if (idx >= 0) {
      const current = webRecordsMemory[idx];
      webRecordsMemory[idx] = {
        ...current,
        syncStatus: updates.syncStatus,
        syncError:
          updates.syncError !== undefined ? updates.syncError : current.syncError,
        lastSyncedAt:
          updates.lastSyncedAt !== undefined
            ? updates.lastSyncedAt
            : current.lastSyncedAt,
        updatedAt: updates.updatedAt ?? current.updatedAt,
        receiptImagePath:
          updates.receiptImagePath !== undefined
            ? updates.receiptImagePath
            : current.receiptImagePath,
        cloudId: updates.cloudId !== undefined ? updates.cloudId : current.cloudId,
        userId: updates.userId !== undefined ? updates.userId : current.userId,
      };
    }
    return;
  }

  const db = await getDatabase();
  const current = await db.getFirstAsync<MilkRecordRow>(
    'SELECT * FROM milk_records WHERE id = ?',
    id
  );
  if (!current) {
    return;
  }

  await db.runAsync(
    `UPDATE milk_records
     SET sync_status = ?,
         sync_error = ?,
         last_synced_at = ?,
         updated_at = ?,
         receipt_image_path = ?,
         cloud_id = ?,
         user_id = ?
     WHERE id = ?`,
    updates.syncStatus,
    updates.syncError !== undefined ? updates.syncError : (current.sync_error ?? null),
    updates.lastSyncedAt !== undefined
      ? updates.lastSyncedAt
      : (current.last_synced_at ?? null),
    updates.updatedAt ?? current.updated_at,
    updates.receiptImagePath !== undefined
      ? updates.receiptImagePath
      : (current.receipt_image_path ?? null),
    updates.cloudId !== undefined ? updates.cloudId : (current.cloud_id ?? null),
    updates.userId !== undefined ? updates.userId : (current.user_id ?? null),
    id
  );
}

export async function getPendingSyncRecordsForUser(
  userId: string
): Promise<MilkBillRecord[]> {
  const all = await getAllMilkRecords(userId);
  return all.filter(
    (record) =>
      !record.isDemo &&
      record.userId === userId &&
      (record.syncStatus === 'pending' || record.syncStatus === 'failed')
  );
}

export async function getUnassignedOfflineRecordsCount(): Promise<number> {
  const all = await getAllMilkRecords(null);
  return all.filter((record) => !record.isDemo && record.userId === null).length;
}

export async function assignUnownedOfflineRecordsToUser(
  userId: string
): Promise<number> {
  if (Platform.OS === 'web') {
    let count = 0;
    webRecordsMemory = webRecordsMemory.map((item) => {
      if (!item.isDemo && item.userId === null) {
        count += 1;
        return {
          ...item,
          userId,
          syncStatus: 'pending',
          syncError: null,
        };
      }
      return item;
    });
    return count;
  }

  const db = await getDatabase();
  const result = await db.runAsync(
    `UPDATE milk_records
     SET user_id = ?,
         sync_status = CASE WHEN sync_status = 'synced' THEN 'synced' ELSE 'pending' END,
         sync_error = NULL
     WHERE is_demo = 0 AND user_id IS NULL`,
    userId
  );
  return result.changes;
}

export async function getLastAuthenticatedUserId(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return webLastAuthUserId;
  }
  const db = await getDatabase();
  const row = await db.getFirstAsync<MetaRow>(
    'SELECT value FROM app_meta WHERE key = ?',
    'last_authenticated_user_id'
  );
  return row?.value || null;
}

export async function setLastAuthenticatedUserId(userId: string): Promise<void> {
  if (Platform.OS === 'web') {
    webLastAuthUserId = userId;
    return;
  }
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)',
    'last_authenticated_user_id',
    userId
  );
}

export async function getUnownedOfflineRequiresClaim(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return webUnownedRequiresExplicitClaim;
  }
  const db = await getDatabase();
  const row = await db.getFirstAsync<MetaRow>(
    'SELECT value FROM app_meta WHERE key = ?',
    'unowned_requires_explicit_claim'
  );
  return row?.value === '1';
}

export async function setUnownedOfflineRequiresClaim(required: boolean): Promise<void> {
  if (Platform.OS === 'web') {
    webUnownedRequiresExplicitClaim = required;
    return;
  }
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)',
    'unowned_requires_explicit_claim',
    required ? '1' : '0'
  );
}

export async function getPendingDeletions(
  userId: string
): Promise<PendingDeletionRecord[]> {
  if (Platform.OS === 'web') {
    return webPendingDeletionsMemory.filter((item) => item.userId === userId);
  }

  const db = await getDatabase();
  const rows = await db.getAllAsync<PendingDeletionRow>(
    'SELECT * FROM pending_deletions WHERE user_id = ? ORDER BY created_at ASC',
    userId
  );
  return rows.map((row) => ({
    id: row.id,
    cloudId: row.cloud_id,
    userId: row.user_id,
    receiptImagePath: row.receipt_image_path,
    createdAt: row.created_at,
  }));
}

export async function removePendingDeletion(id: string): Promise<void> {
  if (Platform.OS === 'web') {
    webPendingDeletionsMemory = webPendingDeletionsMemory.filter(
      (item) => item.id !== id
    );
    return;
  }

  const db = await getDatabase();
  await db.runAsync('DELETE FROM pending_deletions WHERE id = ?', id);
}

export async function deleteMilkRecord(
  id: string,
  activeUserId: string | null = null
): Promise<void> {
  const existing = await getMilkRecordById(id, activeUserId);
  if (!existing) {
    return;
  }

  const shouldQueueCloudDelete =
    !existing.isDemo &&
    Boolean(existing.cloudId) &&
    Boolean(existing.lastSyncedAt) &&
    Boolean(existing.userId) &&
    existing.userId === activeUserId;

  if (Platform.OS === 'web') {
    if (shouldQueueCloudDelete && existing.cloudId && existing.userId) {
      webPendingDeletionsMemory.push({
        id: `del-${Date.now()}`,
        cloudId: existing.cloudId,
        userId: existing.userId,
        receiptImagePath: existing.receiptImagePath,
        createdAt: new Date().toISOString(),
      });
    }
    webRecordsMemory = webRecordsMemory.filter((item) => item.id !== id);
    return;
  }

  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    if (shouldQueueCloudDelete && existing.cloudId && existing.userId) {
      await db.runAsync(
        `INSERT OR REPLACE INTO pending_deletions (
          id, cloud_id, user_id, receipt_image_path, created_at
        ) VALUES (?, ?, ?, ?, ?)`,
        generateUuidV4(),
        existing.cloudId,
        existing.userId,
        existing.receiptImagePath,
        new Date().toISOString()
      );
    }
    await db.runAsync('DELETE FROM milk_records WHERE id = ?', id);
  });

  if (existing.localImageUri) {
    await deleteLocalBillImage(existing.localImageUri);
  }
}

export async function clearAllMilkRecords(
  activeUserId: string | null = null
): Promise<void> {
  if (Platform.OS === 'web') {
    const ownedToDelete = webRecordsMemory.filter((item) =>
      activeUserId ? item.userId === activeUserId : item.userId === null
    );
    const deleteIds = new Set(ownedToDelete.map((r) => r.id));
    webRecordsMemory = webRecordsMemory.filter((item) => !deleteIds.has(item.id));
    return;
  }

  const db = await getDatabase();
  const rowsToDelete = activeUserId
    ? await db.getAllAsync<Pick<MilkRecordRow, 'local_image_uri'>>(
        'SELECT local_image_uri FROM milk_records WHERE user_id = ?',
        activeUserId
      )
    : await db.getAllAsync<Pick<MilkRecordRow, 'local_image_uri'>>(
        'SELECT local_image_uri FROM milk_records WHERE user_id IS NULL'
      );

  // Never silently wipe unowned offline records when clearing a signed-in account's local cache.
  if (activeUserId) {
    await db.runAsync('DELETE FROM milk_records WHERE user_id = ?', activeUserId);
  } else {
    await db.runAsync('DELETE FROM milk_records WHERE user_id IS NULL');
  }

  for (const item of rowsToDelete) {
    if (item.local_image_uri) {
      await deleteLocalBillImage(item.local_image_uri);
    }
  }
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
    return { ...DEFAULT_FARMER_PROFILE };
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
