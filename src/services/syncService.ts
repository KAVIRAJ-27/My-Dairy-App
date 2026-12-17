import { File } from 'expo-file-system';
import * as Network from 'expo-network';
import { Platform } from 'react-native';

import {
  deleteMilkRecord,
  getAllMilkRecords,
  getMilkRecordByCloudId,
  getMilkRecordById,
  getPendingDeletions,
  getPendingSyncRecordsForUser,
  isValidUuid,
  removePendingDeletion,
  saveMilkRecord,
  updateRecordSyncState,
} from '@/services/database';
import {
  cleanupCompressedTempImage,
  compressBillImageForUpload,
  type BillImageCompressionResult,
} from '@/services/imageCompressor';
import {
  doesLocalBillImageExist,
  validateSupportedBillImage,
} from '@/services/imageStorage';
import { getSupabaseConfigStatus, MILK_BILLS_BUCKET, supabase } from '@/services/supabase';
import {
  buildCanonicalReceiptPath,
  mapRecordToSupabaseInsert,
  mapSupabaseRowToLocalInput,
  toDbSession,
} from '@/services/syncMapper';
import type {
  MilkBillRecord,
  SyncOutcomeCode,
  SyncOutcomeMetadata,
} from '@/types/dairy';
import type { Database } from '@/types/database';

type SupabaseMilkRow = Database['public']['Tables']['milk_records']['Row'];

export interface SyncRunResult {
  pushedCount: number;
  deletedCount: number;
  pulledCount: number;
  failedCount: number;
  skippedOffline: boolean;
  outcomeCode: SyncOutcomeCode;
  message: string;
  errorMessage: string | null;
}

export function buildLocalizedSyncMessage(
  outcome: SyncOutcomeMetadata,
  syncStrings: {
    notConfigured: string;
    offlineQueued: string;
    upToDate: string;
    completeSummary: string;
    partialFailed: string;
    failed: string;
    uploadedPart: string;
    pulledPart: string;
    deletedPart: string;
  },
  formatFn: (tpl: string, vars?: Record<string, string | number>) => string
): string {
  switch (outcome.code) {
    case 'not_configured':
      return syncStrings.notConfigured;
    case 'offline':
      return syncStrings.offlineQueued;
    case 'up_to_date':
      return syncStrings.upToDate;
    case 'partial_failed':
      return formatFn(syncStrings.partialFailed, {
        pushed: outcome.pushedCount,
        failed: outcome.failedCount,
      });
    case 'complete': {
      const parts: string[] = [];
      if (outcome.pushedCount > 0) {
        parts.push(formatFn(syncStrings.uploadedPart, { count: outcome.pushedCount }));
      }
      if (outcome.pulledCount > 0) {
        parts.push(formatFn(syncStrings.pulledPart, { count: outcome.pulledCount }));
      }
      if (outcome.deletedCount > 0) {
        parts.push(formatFn(syncStrings.deletedPart, { count: outcome.deletedCount }));
      }
      return parts.length > 0
        ? formatFn(syncStrings.completeSummary, { details: parts.join(', ') })
        : syncStrings.upToDate;
    }
    case 'failed':
      return syncStrings.failed;
  }
}

let activeSyncPromise: Promise<SyncRunResult> | null = null;

export async function checkDeviceOnline(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    if (!state.isConnected) {
      return false;
    }
    if (state.isInternetReachable === false) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getContentTypeForExtension(ext: string): string {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

async function readImageArrayBuffer(uri: string): Promise<ArrayBuffer> {
  if (Platform.OS === 'web') {
    const res = await fetch(uri);
    return res.arrayBuffer();
  }
  const file = new File(uri);
  return file.arrayBuffer();
}

async function ensureReceiptImageUploaded(
  record: MilkBillRecord,
  authenticatedUserId: string
): Promise<string | null> {
  if (!supabase) {
    return record.receiptImagePath;
  }

  if (!record.localImageUri || !doesLocalBillImageExist(record.localImageUri)) {
    return record.receiptImagePath;
  }

  const check = validateSupportedBillImage(record.localImageUri);
  if (!check.valid) {
    throw new Error(check.error ?? 'Unsupported receipt image format.');
  }

  const cloudUuid = record.cloudId ?? record.id;
  if (!isValidUuid(cloudUuid)) {
    throw new Error('Missing valid UUID for bill record.');
  }

  // Always enforce <user_uuid>/<year>/<month>/<filename> for private bucket RLS.
  const hasExistingCanonicalPath = Boolean(
    record.receiptImagePath &&
      record.receiptImagePath.startsWith(`${authenticatedUserId}/`)
  );

  let compressed: BillImageCompressionResult | null = null;
  try {
    // Fast duplicate check when canonical path already exists (e.g. partial sync retry).
    if (hasExistingCanonicalPath && record.receiptImagePath) {
      const existingPath = record.receiptImagePath;
      const lastSlash = existingPath.lastIndexOf('/');
      const folderPath = existingPath.slice(0, lastSlash);
      const fileName = existingPath.slice(lastSlash + 1);
      const { data: existingFiles } = await supabase.storage
        .from(MILK_BILLS_BUCKET)
        .list(folderPath, { search: fileName, limit: 10 });
      if (existingFiles?.some((f) => f.name === fileName)) {
        return existingPath;
      }
    }

    // Compress into a temporary upload copy (<= 500 KB target when readable) while
    // preserving the original higher-quality local image intact for OCR and review.
    compressed = await compressBillImageForUpload(record.localImageUri);

    const targetPath =
      hasExistingCanonicalPath && record.receiptImagePath
        ? record.receiptImagePath
        : buildCanonicalReceiptPath({
            userId: authenticatedUserId,
            collectionDate: record.collectionDate,
            cloudId: cloudUuid,
            billNumber: record.billNumber,
            extension: compressed.extension,
          });

    const lastSlash = targetPath.lastIndexOf('/');
    const folderPath = targetPath.slice(0, lastSlash);
    const fileName = targetPath.slice(lastSlash + 1);

    // Prevent duplicate image uploads on retry if the object is already in storage.
    const { data: existingFiles } = await supabase.storage
      .from(MILK_BILLS_BUCKET)
      .list(folderPath, { search: fileName, limit: 10 });

    const alreadyUploaded = existingFiles?.some((f) => f.name === fileName) ?? false;
    if (alreadyUploaded) {
      return targetPath;
    }

    const bytes = await readImageArrayBuffer(compressed.uri);
    const contentType = compressed.contentType || getContentTypeForExtension(compressed.extension);

    const { error: uploadError } = await supabase.storage
      .from(MILK_BILLS_BUCKET)
      .upload(targetPath, bytes, {
        contentType,
        upsert: false,
      });

    if (uploadError) {
      const msg = uploadError.message.toLowerCase();
      const statusCode =
        'statusCode' in uploadError ? String(uploadError.statusCode) : '';
      if (
        statusCode === '409' ||
        msg.includes('already exists') ||
        msg.includes('duplicate')
      ) {
        return targetPath;
      }
      throw new Error(`Bill photo upload failed: ${uploadError.message}`);
    }

    return targetPath;
  } finally {
    await cleanupCompressedTempImage(compressed);
  }
}

async function findRemoteDuplicateRow(
  record: MilkBillRecord,
  authenticatedUserId: string
): Promise<SupabaseMilkRow | null> {
  if (!supabase) return null;

  const cloudUuid = record.cloudId ?? record.id;
  const { data, error } = await supabase
    .from('milk_records')
    .select('*')
    .eq('user_id', authenticatedUserId)
    .eq('record_date', record.collectionDate)
    .eq('session', toDbSession(record.shift));

  if (error || !data) {
    return null;
  }

  const normalizedBill = record.billNumber.trim().toLowerCase();
  return (
    data.find((row) => {
      if (row.id === cloudUuid) return false;
      const sameBill =
        normalizedBill.length >= 3 &&
        (row.bill_number ?? '').trim().toLowerCase() === normalizedBill;
      const sameAmount = Math.abs(Number(row.amount) - record.totalAmount) < 0.01;
      return sameBill || sameAmount;
    }) ?? null
  );
}

async function upsertMilkRecordWithSchemaFallback(
  record: MilkBillRecord,
  authenticatedUserId: string,
  receiptImagePath: string | null
): Promise<SupabaseMilkRow> {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }

  const payloadWithFarmerName = mapRecordToSupabaseInsert(
    record,
    authenticatedUserId,
    receiptImagePath,
    true
  );

  const firstAttempt = await supabase
    .from('milk_records')
    .upsert(payloadWithFarmerName, { onConflict: 'id' })
    .select('*')
    .single();

  if (!firstAttempt.error && firstAttempt.data) {
    return firstAttempt.data;
  }

  // Fallback if migration 003 (farmer_name column) has not been applied yet.
  const errMsg = firstAttempt.error?.message ?? '';
  const errCode = firstAttempt.error?.code ?? '';
  if (
    errCode === 'PGRST204' ||
    errCode === '42703' ||
    errMsg.toLowerCase().includes('farmer_name')
  ) {
    const basePayload = mapRecordToSupabaseInsert(
      record,
      authenticatedUserId,
      receiptImagePath,
      false
    );
    const secondAttempt = await supabase
      .from('milk_records')
      .upsert(basePayload, { onConflict: 'id' })
      .select('*')
      .single();

    if (!secondAttempt.error && secondAttempt.data) {
      return secondAttempt.data;
    }

    if (secondAttempt.error?.code === '23505') {
      throw new Error(
        `A bill with number "${record.billNumber}" for ${record.collectionDate} (${record.shift}) already exists in your cloud records.`
      );
    }

    throw new Error(
      secondAttempt.error?.message ?? 'Could not save milk record to Supabase.'
    );
  }

  if (errCode === '23505') {
    throw new Error(
      `A bill with number "${record.billNumber}" for ${record.collectionDate} (${record.shift}) already exists in your cloud records.`
    );
  }

  throw new Error(
    firstAttempt.error?.message ?? 'Could not save milk record to Supabase.'
  );
}

async function assertAuthenticatedFarmer(expectedUserId: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new Error('Please sign in with Google before syncing to the cloud.');
  }
  if (data.user.id !== expectedUserId) {
    throw new Error('Authenticated farmer changed. Sync aborted for safety.');
  }
}

export async function syncSingleRecordToSupabase(
  recordId: string,
  authenticatedUserId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || !getSupabaseConfigStatus().isConfigured) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

  const online = await checkDeviceOnline();
  if (!online) {
    return {
      ok: false,
      error: 'No internet connection. Record stays saved locally and will sync when online.',
    };
  }

  const record = await getMilkRecordById(recordId, authenticatedUserId);
  if (!record || record.isDemo) {
    return { ok: false, error: 'Record is not eligible for cloud sync.' };
  }

  if (record.userId !== authenticatedUserId) {
    return {
      ok: false,
      error: 'Cannot upload a record that is not linked to your signed-in account.',
    };
  }

  try {
    await assertAuthenticatedFarmer(authenticatedUserId);

    await updateRecordSyncState(record.id, {
      syncStatus: 'syncing',
      syncError: null,
    });

    const uploadedPath = await ensureReceiptImageUploaded(
      record,
      authenticatedUserId
    );

    if (uploadedPath && uploadedPath !== record.receiptImagePath) {
      await updateRecordSyncState(record.id, {
        syncStatus: 'syncing',
        receiptImagePath: uploadedPath,
      });
    }

    // Prevent duplicate records in cloud if this local bill has not synced before.
    if (!record.lastSyncedAt) {
      const existingRemote = await findRemoteDuplicateRow(
        record,
        authenticatedUserId
      );
      if (existingRemote) {
        await updateRecordSyncState(record.id, {
          syncStatus: 'synced',
          cloudId: existingRemote.id,
          receiptImagePath: existingRemote.receipt_image_path ?? uploadedPath,
          lastSyncedAt: new Date().toISOString(),
          syncError: null,
        });
        return { ok: true };
      }
    }

    const syncedRow = await upsertMilkRecordWithSchemaFallback(
      record,
      authenticatedUserId,
      uploadedPath
    );

    await updateRecordSyncState(record.id, {
      syncStatus: 'synced',
      cloudId: syncedRow.id,
      userId: syncedRow.user_id,
      receiptImagePath: syncedRow.receipt_image_path ?? uploadedPath,
      lastSyncedAt: new Date().toISOString(),
      syncError: null,
    });

    return { ok: true };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to sync milk record to Supabase.';
    await updateRecordSyncState(record.id, {
      syncStatus: 'failed',
      syncError: message,
    });
    return { ok: false, error: message };
  }
}

async function processPendingDeletions(
  authenticatedUserId: string
): Promise<number> {
  if (!supabase) return 0;

  const deletions = await getPendingDeletions(authenticatedUserId);
  let deletedCount = 0;

  for (const item of deletions) {
    const { error: deleteErr } = await supabase
      .from('milk_records')
      .delete()
      .eq('id', item.cloudId)
      .eq('user_id', authenticatedUserId);

    if (deleteErr) {
      throw new Error(`Failed to remove deleted record from cloud: ${deleteErr.message}`);
    }

    if (item.receiptImagePath) {
      await supabase.storage
        .from(MILK_BILLS_BUCKET)
        .remove([item.receiptImagePath]);
    }

    await removePendingDeletion(item.id);
    deletedCount += 1;
  }

  return deletedCount;
}

async function pullFarmerRecordsFromCloud(
  authenticatedUserId: string
): Promise<number> {
  if (!supabase) return 0;

  const { data, error } = await supabase
    .from('milk_records')
    .select('*')
    .eq('user_id', authenticatedUserId)
    .order('record_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Unable to fetch cloud milk records: ${error.message}`);
  }

  if (!data || data.length === 0) {
    return 0;
  }

  let pulledCount = 0;
  const localRecords = await getAllMilkRecords(authenticatedUserId);
  const localByCloudId = new Map<string, MilkBillRecord>();
  for (const r of localRecords) {
    if (r.cloudId) {
      localByCloudId.set(r.cloudId, r);
    }
    localByCloudId.set(r.id, r);
  }

  for (const row of data) {
    const existingLocal =
      localByCloudId.get(row.id) ??
      (await getMilkRecordByCloudId(row.id, authenticatedUserId));

    // Never overwrite un-synced local edits waiting in the offline queue.
    if (
      existingLocal &&
      (existingLocal.syncStatus === 'pending' ||
        existingLocal.syncStatus === 'syncing' ||
        existingLocal.syncStatus === 'failed')
    ) {
      continue;
    }

    const mappedInput = mapSupabaseRowToLocalInput(row, existingLocal);
    await saveMilkRecord(mappedInput, authenticatedUserId);
    pulledCount += 1;
  }

  return pulledCount;
}

/**
 * Runs a deduplicated full bidirectional sync for the authenticated farmer:
 * 1. Pushes queued deletions
 * 2. Uploads pending/failed records + private receipt images
 * 3. Pulls records owned by this authenticated farmer
 */
export async function runFullCloudSync(
  authenticatedUserId: string
): Promise<SyncRunResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const execute = async (): Promise<SyncRunResult> => {
    const config = getSupabaseConfigStatus();
    if (!config.isConfigured || !supabase) {
      return {
        pushedCount: 0,
        deletedCount: 0,
        pulledCount: 0,
        failedCount: 0,
        skippedOffline: false,
        outcomeCode: 'not_configured',
        message: 'Supabase is not configured.',
        errorMessage: config.missingReason,
      };
    }

    const online = await checkDeviceOnline();
    if (!online) {
      return {
        pushedCount: 0,
        deletedCount: 0,
        pulledCount: 0,
        failedCount: 0,
        skippedOffline: true,
        outcomeCode: 'offline',
        message: 'Offline — records are saved locally and will sync automatically when online.',
        errorMessage: null,
      };
    }

    try {
      await assertAuthenticatedFarmer(authenticatedUserId);

      const deletedCount = await processPendingDeletions(authenticatedUserId);
      const pendingRecords = await getPendingSyncRecordsForUser(
        authenticatedUserId
      );

      let pushedCount = 0;
      let failedCount = 0;
      let firstError: string | null = null;

      for (const record of pendingRecords) {
        const res = await syncSingleRecordToSupabase(
          record.id,
          authenticatedUserId
        );
        if (res.ok) {
          pushedCount += 1;
        } else {
          failedCount += 1;
          if (!firstError && res.error) {
            firstError = res.error;
          }
        }
      }

      const pulledCount = await pullFarmerRecordsFromCloud(authenticatedUserId);

      const summaryParts: string[] = [];
      if (pushedCount > 0) summaryParts.push(`${pushedCount} uploaded`);
      if (pulledCount > 0) summaryParts.push(`${pulledCount} synced from cloud`);
      if (deletedCount > 0) summaryParts.push(`${deletedCount} deletion(s) synced`);

      const message =
        failedCount > 0
          ? `${pushedCount} uploaded, ${failedCount} failed.`
          : summaryParts.length > 0
            ? `Cloud sync complete (${summaryParts.join(', ')}).`
            : 'All records are up to date.';

      const outcomeCode: SyncOutcomeCode =
        failedCount > 0
          ? 'partial_failed'
          : summaryParts.length > 0
            ? 'complete'
            : 'up_to_date';

      return {
        pushedCount,
        deletedCount,
        pulledCount,
        failedCount,
        skippedOffline: false,
        outcomeCode,
        message,
        errorMessage: firstError,
      };
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Cloud synchronization failed.';
      return {
        pushedCount: 0,
        deletedCount: 0,
        pulledCount: 0,
        failedCount: 0,
        skippedOffline: false,
        outcomeCode: 'failed',
        message: 'Cloud synchronization failed.',
        errorMessage,
      };
    }
  };

  activeSyncPromise = execute().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}

/**
 * Generates a short-lived signed URL for viewing a private receipt image
 * stored in the `milk-bills` bucket when no local file copy exists.
 */
export async function getSignedBillImageUrl(
  receiptImagePath: string | null,
  authenticatedUserId: string | null
): Promise<string | null> {
  if (!supabase || !receiptImagePath || !authenticatedUserId) {
    return null;
  }

  if (!receiptImagePath.startsWith(`${authenticatedUserId}/`)) {
    return null;
  }

  const { data, error } = await supabase.storage
    .from(MILK_BILLS_BUCKET)
    .createSignedUrl(receiptImagePath, 3600);

  if (error || !data?.signedUrl) {
    return null;
  }

  return data.signedUrl;
}

export async function deleteRecordWithCloudSync(
  recordId: string,
  activeUserId: string | null
): Promise<void> {
  await deleteMilkRecord(recordId, activeUserId);
  if (activeUserId && supabase && (await checkDeviceOnline())) {
    try {
      await assertAuthenticatedFarmer(activeUserId);
      await processPendingDeletions(activeUserId);
    } catch {
      // Deletion remains safely queued in pending_deletions for retry when online.
    }
  }
}
